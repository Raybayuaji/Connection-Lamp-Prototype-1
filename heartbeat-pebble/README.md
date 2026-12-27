# Heartbeat Pebble V0.1

A handheld pebble. Touch it until it has your heartbeat, let go, and it keeps pulsing that rhythm as light until you switch it off or the battery runs out. It is an emotional object, not a medical device.

**Status: no hardware has been built or tested.** The logic passes its tests on synthetic signals, the firmware compiles for the XIAO ESP32-C3, and the enclosure passes a digital fit check.

![The pebble cut open](enclosure/section.png)

| Start here | |
|---|---|
| [DECISIONS.md](DECISIONS.md) | Sensor, LED, power and charging choices, with sources |
| [simulator/index.html](simulator/index.html) | Open in a browser. Runs the real firmware logic |
| [hardware/BOM.md](hardware/BOM.md) | What to buy first |
| [hardware/WIRING.md](hardware/WIRING.md) | Diagram, pin table, AD8232 rework |
| [hardware/TEST_PLAN.md](hardware/TEST_PLAN.md) | Read the safety part before touching anything |

## Commands

```sh
cd firmware
pio test -e native                  # 22 logic tests, no board needed
pio run -e bringup -t upload        # bench build that records captures
pio run -e max30102 -t upload       # the real thing, fingertip sensor
pio run -e ad8232 -t upload         # two-hand electrode version

cd ..
python tools/power_model.py                     # runtime estimate
pip install manifold3d numpy trimesh matplotlib
python enclosure/pebble.py                      # fit check, then STL files
pip install ziglang && python simulator/build.py   # after changing firmware logic
```

## Changing how it feels

Everything is in [`firmware/include/pebble_config.h`](firmware/include/pebble_config.h). Tune the curve in the simulator, copy the lines it gives you, rebuild.

## Printing

White PLA or PETG, 0.2 mm layers. Print `pebble_top` seam down, `pebble_bottom_max30102` base down with supports, `pebble_tray` flat. Print `diffusion_test_strip` first: it tells you how thin the top can be. Measure your parts against `PARTS` in `enclosure/pebble.py` before printing the shell.
