# Decisions, Heartbeat Pebble V0.1

Nothing here has been tested on hardware. "Works" below only ever means "passes on synthetic signals" or "compiles".

## How far to trust the sources

I read Seeed's schematic and Torex's charger datasheet. I could not open the Analog Devices or Espressif datasheets from the build environment, so the AD8232, MAX30102 and ESP32-C3 current figures still need checking against the PDFs. Each fact is marked:

- **[read]** I read the vendor's own document or design file.
- **[excerpt]** I saw the vendor datasheet only as search-result text. Check the page before relying on it.
- **[secondary]** Forum, blog or shop page.
- **[assumed]** My engineering estimate.

## Summary

| Question | Decision |
|---|---|
| Sensor | MAX30102, one fingertip. AD8232 stays as a build option |
| LEDs | Four plain white LEDs, one MOSFET, one PWM pin. Not addressable |
| Runtime | About 24 h awake, about 50 h with light sleep. Both are calculated |
| Charging | The board charges at about 370-380 mA. Buy a cell rated for 500 mA charging, or change one resistor on the board |
| Charge while using | Light playback only. Capture is locked, and electrodes must not be touched |

## 1. Sensor: MAX30102

| | AD8232, one electrode per hand | MAX30102, one fingertip |
|---|---|---|
| What it senses | Heart voltage across the chest | Blood volume in the fingertip |
| Reliability in this object | Sharp beats, but dry skin, hand tremor and 50 Hz hum all land on a millivolt signal | Large signal, no mains pickup problem. Weak with cold fingers, movement or hard pressing |
| Gesture | Both hands, held still. More meaningful | One finger resting on a dimple. Easier to do right first time |
| Works as sold? | **Not with two electrodes.** See below | Yes, if the I2C pull-ups go to 3.3 V |
| Board size | 35.6 x 27.9 mm | About 20 x 15 mm [assumed, varies by seller] |
| Enclosure | Stock board does not fit under the battery at 60 x 52 mm. Needs a custom PCB of 25 x 18 mm or less, plus two metal contacts | Fits. Needs one window |
| Electrical safety | Metal wired to a circuit touches both hands | No metal touches the body |

**The two-electrode problem.** The brief was right to doubt this. On the SparkFun AD8232 board, a zero-ohm link (R19) ties the AC/DC pin to ground, selecting DC leads-off detection, and two 10 M resistors pull both inputs to 3.3 V through R17 [read, S1]. The datasheet describes DC leads-off as a three-electrode mode, and AC leads-off as the one for two electrodes [excerpt, S2]. It also says that with two electrodes the right-leg-drive output can bias the inputs through 10 M resistors [excerpt, S2]. So a stock board of that design with only two contacts has no defined body voltage and will most likely sit at the supply rail. Clone boards probably copy this circuit, but check yours.

Analog Devices' own "heart rate at the hands" circuit uses stainless electrodes **with a third, driven electrode at the hands** [excerpt, S2]. If you go back to ECG, fit a third contact beside one of the two. It solves more than the rework does.

**What we lose.** Two hands around the object is the better gesture. I chose reliability because a pebble that often says "try again" breaks the feeling sooner than a one-finger gesture does.

**One interface.** `PulseSensor` in `firmware/lib/pebble_core/src/pulse_sensor.h`. Only the sensor drivers know which part is fitted. Build with `-e max30102` or `-e ad8232`.

Other MAX30102 facts used: 1.8 V logic supply and a separate LED supply, about 600 uA typical, 0.7 uA in shutdown, 5.6 x 3.3 x 1.55 mm package [excerpt, S3]. Register addresses come from SparkFun's library [read, S4]. Some breakouts pull I2C up to 1.8 V, which a 3.3 V board may not read as high [secondary, S5].

## 2. LEDs: four plain white LEDs on PWM

All four pulse together, so there is nothing to address.

| | Addressable (WS2812B, SK6812) | Plain white + MOSFET |
|---|---|---|
| Supply | About 3.5-5.3 V [secondary, S6]. A LiPo spends its last part below that, and 3.3 V is under it, so a boost converter is likely | Straight from the battery |
| Idle current, four LEDs | 1.6-4 mA, always, at 0.4-1 mA each [secondary, S6, S7] | Practically zero |
| During processor sleep | Hold the last colour, need the CPU to change it | PWM hardware keeps running [read, S8] |
| White | Mixed from RGB, or an RGBW type | Real white, choice of warmth |
| Extra parts | Boost converter, level shifting | One MOSFET, five resistors |

Four more milliamps would cut runtime from about 51 h to 34 h. The cost of plain LEDs: brightness falls with battery voltage. The firmware measures the battery and corrects for it down to 3.5 V.

- 100 ohm per LED gives 13 mA at 4.2 V and 6 mA at 3.5 V, for a 2.9 V LED [assumed]. PWM holds the average at 6 mA. **Measure your LED's voltage at 6 mA and set `LED_VF`.**
- AO3400A is specified at 2.5 V gate drive, 48 milliohm maximum [excerpt, S9], so a 3.3 V pin drives it fully.
- Warm white (2700-3000 K) suits the object better than cool white. Taste, not engineering.

## 3. Power

You were right about the old figure. 24 mA constant drains 500 mAh in 20.8 h with nothing else running. The old 25-28 h is only reachable because the light pulses.

From `tools/power_model.py`, which reads the real light curve. 85% of 500 mAh is treated as usable [assumed].

- Light: the lub-dub curve averages 18% of full brightness at 70 BPM, so 24 mA becomes **4.4 mA**.
- Board: this now matters more than the LEDs.

| Board state | Board current | Runtime at 70 BPM |
|---|---|---|
| Awake at 80 MHz, every clock on | 22 mA [excerpt, S10] | 16 h |
| Awake at 80 MHz, CPU idle | 13 mA [excerpt, S10] | 24 h |
| **Light sleep, cautious (plan on this)** | 4 mA [read, S11: Seeed's figure with Wi-Fi] | **51 h** |
| Light sleep, hopeful | 1 mA [assumed] | 79 h |

The firmware sleeps between 16 ms light steps with the PWM kept alive from the RC oscillator, the mode Espressif documents for this [read, S8]. If that misbehaves, expect about 24 h.

At 3.30 V the firmware turns the light off and enters deep sleep, about 44 uA [read, S11]. The cell's own protection board is the backstop, not the plan. Because sleep still draws a little, switch it off or recharge within a couple of weeks.

## 4. Charging

**Charge current.** Seeed lists 380 mA fast, 40 mA trickle [read, S11]. For a 500 mAh cell that is 0.76C. Cell makers disagree: some 503035 sheets allow 250 mA at most, others 500 mA [excerpt, S12, S13]. The current is set by one resistor on the board, R22.

> **Buying rule:** the seller must state a maximum charge current of 500 mA (1C). If they cannot, do not charge that cell from an unmodified XIAO.

The old 1.7-2.2 h charging time is plausible: 500 / 380 = 1.3 h plus the slow final stage.

**The charger chip** is a Torex XC6802 with a 2.7k set resistor, R22 [read, S15]. Its formula is 1000 / R, so 370 mA, which agrees with Seeed's 380 mA [read, S14]. It charges to 4.2 V +/-0.7%, trickles below 2.9 V, stops at a tenth of the set current and shuts itself down at 115 C [read, S14]. Schematic v1.3 notes an ETA4054 in revision 1.1, so an old board may carry a different chip.

It has **no battery temperature input** in any package [read, S14]. Nothing stops it charging a hot cell in a sealed shell, so supervise charging.

**A gentler option.** Replacing R22 with 4.7k gives about 213 mA, or 0.43C, which suits even the 250 mA cells. A full charge then takes roughly 3 hours or more. It is a tiny surface-mount part, so do this only if you are comfortable with that rework, and measure the current afterwards (T8).

**Using it while charging.** Seeed says the battery may stay connected while USB is in [read, S11]. The schematic agrees: with USB in, a MOSFET (Q1) disconnects the battery from the board's 3.3 V regulator, which then runs from USB through a diode [read, S15]. Only our LEDs, wired straight to the battery, still draw from the cell. The light's average draw (4.4 mA) is far below the roughly 37 mA stop threshold, so charging should still end. My position:

- Playback on USB: acceptable, after test T8 passes.
- Capture on USB: blocked in firmware, on either sensor.
- Firmware cannot isolate a body from mains. If electrodes are fitted, **never touch them with USB connected**, whatever the light does.

**The switch sits between cell and board,** so off is truly off. The consequence: **it only charges with the switch on.** Use a switch rated 1 A. The common SS12D00 is quoted at 0.3-0.5 A [secondary, S16], too close to 380 mA plus the LEDs.

## 5. Behaviour

- States: boot, waiting for touch, capturing, playback, failed capture.
- Capture needs 7 of the last 8 beat intervals within 18% of their median, a repeating signal, and a rate of 45-180 BPM. It takes about 5 s at a fast rate and 12 s at 45 BPM, and gives up at 25 s.
- One number is stored, in RAM. Playback starts and sensing stops until power is cycled. To capture someone new, switch off and on.
- **Keep holding:** a steady glow that only gets brighter. It never dips, so it cannot be read as a heartbeat.
- **Caught it:** the glow sinks, then the first lub.
- **Didn't catch it:** three short, even flutters, then dark. You must let go before it tries again.
- **USB connected:** a flat, dim glow. **Sensor missing:** dark.
- Two signs of USB are checked, the 5 V pin and the host's data signal. If the sense wire to the processor breaks, it reads as "USB present". If the 4.7k resistor breaks and the cable goes to a plain charger, it is missed. Test T3 covers this.

## 6. What the tests do and do not show

22 tests pass. Synthetic hearts from 45 to 180 BPM, 12 variations each, for both sensors, with natural variation, 50 Hz hum at twice the beat height, noise, jolts, weak beats and tall T waves. At least 335 of 336 are caught in every case.

- Silence, noise, hum alone and fidgeting: never accepted in 300 recordings each.
- **Random-rhythm pulses are accepted about 1% of the time** (8 of 1,000). My first settings let 9% through, so I tightened them. An irregular real rhythm will usually be refused. That is a limit of the object, not a finding about the person.
- Hum beyond about 2.5 times the beat height clips the ADC and ECG capture becomes unreliable.
- The error against the nominal rate reaches 4%, mostly because the synthetic heart itself drifts during capture.
- **I wrote both the signals and the detector.** Real skin will be worse. The bring-up build records raw captures so real data can replace these.

## 7. Enclosure

60 x 52 x 30 mm. The script refuses to export if any part collides. The finger dimple is underneath, so thumb and index finger pinch the pebble and the lit top stays visible. At 30 mm it is chunky; the battery, board, LED and sensor stack sets that.

Component boxes marked (?) in `pebble.py` are typical sizes. **Measure your parts before printing the shell.** Not modelled: wires, solder, foam, print tolerance.

## 8. Other assumptions

- Project lives in its own folder; the thesis code is untouched.
- The pioarduino platform is used because it packages Arduino core 3.x. Version pinned.
- GPIO2, 8 and 9 are left unconnected, because they affect how the chip boots [read, S11].
- Prices in the BOM are my guesses.

## Sources

- S1 [SparkFun AD8232 board files](https://github.com/sparkfun/AD8232_Heart_Rate_Monitor/tree/master/Hardware), schematic and board outline
- S2 [AD8232 datasheet, Analog Devices](https://www.analog.com/media/en/technical-documentation/data-sheets/ad8232.pdf), sections on leads-off detection and measurement at the hands
- S3 [MAX30102 datasheet, Analog Devices](https://www.analog.com/media/en/technical-documentation/data-sheets/max30102.pdf) and [product page](https://www.analog.com/en/products/max30102.html)
- S4 [SparkFun MAX3010x library](https://github.com/sparkfun/SparkFun_MAX3010x_Sensor_Library)
- S5 [Elektroda thread on MAX3010x pull-ups](https://www.elektroda.com/rtvforum/topic3805532.html)
- S6 [Addressable LED comparison, Gingerlabs](https://gingerlabs.de/2022/05/addressable-led-comparison.html) and [WS2812B guide](https://www.studiopieters.nl/neopixels-ws2812b-complete-guide/)
- S7 [WS2812B measurements, LowPowerLab](https://lowpowerlab.com/forum/general-topics/ws2812b-rgb-led-measurements/)
- S8 [ESP-IDF LEDC documentation](https://docs.espressif.com/projects/esp-idf/en/stable/esp32c3/api-reference/peripherals/ledc.html), read from the esp-idf repository
- S9 [AO3400A datasheet](https://www.aosmd.com/res/datasheets/AO3400A.pdf)
- S10 [ESP32-C3 datasheet](https://www.espressif.com/sites/default/files/documentation/esp32-c3_datasheet_en.pdf), modem-sleep current table
- S11 [Seeed XIAO ESP32C3 wiki](https://wiki.seeedstudio.com/XIAO_ESP32C3_Getting_Started/), read from Seeed's wiki repository
- S12 [503035 cell, 250 mA maximum charge](https://www.fpbattery.com/wp-content/uploads/2024/04/fpbattery-503035-3.7V-500mAh-Lithium-Polymer-Battery-Specification.pdf)
- S13 [503035 cell, 500 mA fast charge](https://www.berrybase.de/en/product-datasheet/019234a40e6873c8a35e56f3dbefd864/create)
- S14 [Torex XC6802 datasheet](https://prod-parts-data.s3.amazonaws.com/XC6802A42XMR-G/datasheet/1_XC6802A42XMR-G-Torex-datasheet-181386774.pdf)
- S15 [XIAO ESP32-C3 schematic v1.3, Seeed](https://files.seeedstudio.com/wiki/XIAO_WiFi/Resources/XIAO_ESP32C3_v1.3_SCH_260116.pdf), page 3, power section
- S16 [Miniature slide switch, Proto Supplies](https://protosupplies.com/product/miniature-slide-switch/) and [C&K SS series](https://www.ckswitches.com/media/1430/ss.pdf)
