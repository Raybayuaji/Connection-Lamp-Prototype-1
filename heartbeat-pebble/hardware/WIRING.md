# Wiring

![Wiring diagram](wiring.svg)

Untested on hardware. Regenerate the drawing with `python tools/wiring_svg.py`.

| XIAO pin | Goes to | Why |
|---|---|---|
| BAT+ pad | Cell +, **through the switch** | Off is truly off. Charges only when on |
| BAT- pad | Cell - | |
| D10 / GPIO10 | AO3400A gate, 100k to ground | All four LEDs. The 100k keeps them dark at boot |
| D2 / GPIO4 | Middle of 220k / 220k from BAT+, 100 nF to ground | Battery voltage. **Without it the firmware reads 0 V and stays dark** |
| D3 / GPIO5 | Middle of 4.7k / 6.8k from the 5V pin | USB detection |
| D4 / GPIO6 | MAX30102 SDA | |
| D5 / GPIO7 | MAX30102 SCL | |
| D1 / GPIO3 | AD8232 OUTPUT | ECG version only |
| D6 / GPIO21 | AD8232 SDN | ECG version only |
| D7 / GPIO20 | AD8232 LO+ | ECG version only |
| D4 / GPIO6 | AD8232 LO- | ECG with three electrodes only |
| D0, D8, D9 | Nothing | They affect how the chip boots |

Each LED gets its own 100 ohm resistor. Do not share one: the LEDs would split the current unevenly.

On a breadboard, use an N-channel MOSFET rated for 2.5 V gate drive on a SOT-23 adapter. A 2N7000 is not guaranteed at 3.3 V.

## MAX30102 pull-ups

With the module unpowered, measure from SDA to VIN and from SDA to the output of its small 1.8 V regulator. If the pull-ups go to 1.8 V, remove them (or move the jumper) and fit 4.7k from SDA and SCL to 3.3 V.

## AD8232 with two electrodes

A stock board is set up for three. Either:

**A. Use three electrodes (try this first).** No rework. RA on one hand, LA and RL on the other. Build with `-DECG_THREE_ELECTRODES=1` and wire LO-.

**B. Rework for two.** Designators are from SparkFun's schematic. Clone boards may differ, so trace yours with a meter.
1. Remove R19, bridge R20. The AC/DC pin moves from ground to 3.3 V, selecting AC leads-off.
2. Remove R17. The two 10 M bias resistors are now free of 3.3 V.
3. Wire their shared point to the RLD output, on the chip side of R5.

In this mode LO- stays low and LO+ reports either electrode, so only LO+ is wired.

**Keep the 180k resistors in series with the electrodes.** They limit current into the body if something fails.
