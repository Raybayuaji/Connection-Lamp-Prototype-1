# Cahaya Cerita

Turns a photo into a lithophane you can print and light from behind. It exports a flat panel, a curved panel or a cylinder lamp, plus a base for the lamp and a test strip for your material.

It runs entirely in the browser. The photo is never uploaded, and the built page carries a content security policy that only lets it load its own files.

## Run it

Needs Node 22.18 or newer.

```sh
cd cahaya-cerita
npm install
npm run dev        # open the address it prints
```

| Command | Does |
| --- | --- |
| `npm test` | Geometry tests |
| `npm run build` | Type check and static site in `dist/` |
| `npm run preview` | Serves `dist/` |
| `npm run samples` | Rebuilds and rechecks `samples/` |

`dist/` can go on any static host. It needs a web server; opening the file directly won't work.

## From photo to lamp

1. Save the **test strip** STL and print it standing, in the filament and with the settings you'll use for the picture.
2. In a dark room, hold it over your light. The thinnest even step is your white. The first step that looks as dark as the next one is your black. Enter both.
3. Add your photo, crop it, and check it with the light on.
4. Measure your LED puck, enter it under **Lamp base**, and print the base.
5. Print the picture standing.

Suggested slicer settings for a 0.4 mm nozzle, not yet tested with these files: 0.12 mm layers, 100% infill, no supports, a brim for flat panels, white non-matte PLA.

## Printer: Bambu Lab P1S

| Limit | Value | What the app does |
| --- | --- | --- |
| Build volume | 256 × 256 × 256 mm | Warns when a part exceeds it |
| Default printable height in Bambu Studio | 250 mm | Notes parts between 250 and 256 mm |
| Front-left corner kept for the filament cutter | 18 × 28 mm | Notes parts that must cover it |

A long panel that only fits corner to corner gets a note saying so. Warnings don't block the export. Brims and skirts aren't counted.

Sources: [Bambu Lab P1 page](https://bambulab.com/en-gb/p1) and [print volume limitations](https://wiki.bambulab.com/en/knowledge-sharing/print-volume-limitations). They were read as search excerpts, because the build environment couldn't open those sites.

## Defaults I chose

| Setting | Default | Why |
| --- | --- | --- |
| Shape | Cylinder, 90 mm outer diameter, 100 mm tall | Fits a 60 mm puck |
| Flat, curved | 120 × 90 mm, 120 × 100 mm with a 100° curve | |
| Thickness, white PLA | 0.8 to 3.0 mm | 0.8 mm is about two passes of a 0.4 mm nozzle |
| Border | 3 mm | Wide enough for the top edge to grow out at 45° |
| Detail | 0.3 mm between points | Finer than a 0.4 mm nozzle resolves, with manageable files |
| Base | 60 mm puck, 12 mm high, 10 × 6 mm cable slot | Placeholder; measure yours |
| Fit gap | 0.3 mm on each side | |
| Test strip | 10 steps, 0.4 to 4.0 mm | |

| Material | Thinnest | Thickest |
| --- | --- | --- |
| White PLA | 0.8 | 3.0 |
| White PETG | 0.8 | 3.4 |
| Natural PLA | 1.0 | 4.2 |
| White resin | 0.6 | 3.6 |
| Translucent resin | 1.0 | 4.5 |

The white PLA range matches common lithophane advice. The others are estimates. Resin presets are there for a resin printer; the app says so when you pick one.

Other choices:

- **Width is always the overall width**: straight across for a curved panel, outer diameter for a cylinder. With no border, a bent shape can come out slightly narrower where the picture is bright at its widest point.
- **The relief faces outward and the inside is smooth**, so the base has a true circle to fit.
- **Parts export standing up**, ready to print that way.
- **Thickness follows brightness in a straight line.** Use gamma to shift the midtones.
- **The border is as thick as the thickest part.** On a cylinder it runs along the top and bottom only.
- **On a cylinder the photo's left and right edges meet at the back.** An ordinary photo shows a seam there.
- **Transparent areas and empty space round a zoomed-out photo count as white.**
- **The cable slot is open underneath**, so the cable presses in from below.

## The light preview

Light left after *t* mm is `exp(-k·t)`, with an assumed *k* per material. For the cylinder it adds the uneven spread from a puck at the bottom. It leaves out scattering inside the plastic, layer lines and the colour of your bulb, so treat it as a guide to contrast and not a measurement. It never affects the exported file.

## What the tests check

Every mesh is written as binary STL, read back, and checked two ways: by a checker in this repository (each edge shared by exactly two triangles, consistent direction, no pinched points, one shell, positive volume) and by the [Manifold](https://github.com/elalish/manifold) library.

- All three shapes, with a smooth picture and with noise, with and without borders, at extreme sizes and with every preset
- Overall dimensions in mm
- Thickness measured by casting rays through the exported file: dark is thick, light is thin, and the picture isn't mirrored or upside down
- The seated base and cylinder don't overlap, and the puck pocket is open
- Each strip step is as thick as its label says
- The P1S limits

## Samples

`samples/` holds two drawn test images, five STLs and a screenshot of the app. The picture STLs use 0.4 or 0.6 mm detail to keep the repository small; the app's default is finer.

| File | Size, mm |
| --- | --- |
| `flat-100x75mm.stl` | 100 × 3 × 75 |
| `curved-100x80mm.stl` | 100 × 25.2 × 80 |
| `cylinder-90x100mm.stl` | 90 × 90 × 100 |
| `lamp-base-90mm-puck-60mm.stl` | 95.4 × 95.4 × 15 |
| `test-strip-0.4-4mm.stl` | 120 × 5.6 × 33 |

## Still needs a real print

Nothing here has been printed or sliced yet.

1. **Test strip first.** The thickness ranges and the preview's light loss are assumptions until you do this.
2. **Fit of lamp and base.** Print a short cylinder, about 15 mm tall, with the base before the full lamp. Adjust the fit gap if it binds or rattles.
3. **Puck and cable.** Check the pocket, that the plug passes through the slot, and that the cable lies flat.
4. **The bridge over the cable slot** and the puck floor beside it, printed without support.
5. **Tall flat panels.** Check they stay stuck and don't wobble near the top.
6. **Dark areas directly above bright ones.** They overhang and may look rough.
7. **Heat.** Run the lamp for a few hours and feel the plastic. PLA softens at around 55 to 60 °C. Use LEDs only.
