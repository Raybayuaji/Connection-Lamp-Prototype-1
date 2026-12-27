# Breadboard test plan

Do the tests in order. Stop at a failure. Write down the numbers, because several go back into `pebble_config.h`.

## Safety first

**ECG electrodes: battery power only.**
- Before touching an AD8232 electrode, unplug USB from the XIAO. Also disconnect any bench supply, oscilloscope or meter that is plugged into the wall.
- A laptop on its charger counts as mains. "Only for a second" counts too.
- The firmware blocks capture on USB, but it cannot disconnect the metal from your hands. You do that by unplugging.
- Do not use the electrodes on anyone with a pacemaker or other implanted device. This is not a medical device and its readings mean nothing clinically.

**LiPo**
- Buy a cell with a protection board, from a seller who states a **500 mA** maximum charge current.
- Check polarity with a meter before connecting. Red and black are not standard, and reversal destroys the XIAO.
- Never solder to a connected cell. Tape each lead separately. Cut leads one at a time.
- Do not bend, pierce, squeeze or glue over the cell. If it is puffy, dented, hot or smells sweet, stop using it.
- Charge on a ceramic tile, in sight, never asleep or out of the house. For the first charges keep it outside the shell.
- Store at about 3.8 V. Take dead cells to battery recycling, never household rubbish.
- If one vents: get out and ventilate. Move it outside only if that is safe. Water cools a small LiPo fire.

## Tests

| # | Power | Do | Pass |
|---|---|---|---|
| T1 | USB, no cell | Upload `bringup`. Open the monitor | Prints once a second |
| T2 | Battery, then USB | Check cell polarity, connect it. Build the LED and battery-sense circuit | LEDs breathe slowly on battery, flat glow on USB. `vbat` agrees with a meter on BAT+ within 0.1 V |
| T3 | Both | Measure D3 with USB in and out. Repeat with a plain charger. Then lift the wire to D3 | About 3.0 V in, under 0.6 V out. `usb_pin=1` with the wire lifted |
| T4 | Battery | Finger on MAX30102 for 20 s. Lift off, plug in USB, send `d` | `sensor=1`. Recording shows clear pulses. A finger reads far above 20,000 counts, no finger far below. If not, change `kFinger` |
| T5 | Battery only | AD8232 with sticky electrodes, three wires. Record as in T4 **after letting go** | Clear beats, no flat line at 0 or 3300 |
| T6 | Battery only | AD8232 with two bare metal contacts, reworked board | As T5. Compare how often it catches |
| T7 | Battery | 10 people, 3 tries each. Count each person's pulse for 30 s | At least 24 of 30 caught, within 5 BPM. **Zero captures from a table, sleeve or orange** |
| T8 | USB | Charge from 3.5 V, cell outside the shell, on tile. Meter in series. Check every 10 min | Current at or under the cell's limit. Cell under 40 C. Stops near 4.2 V. Repeat with the light playing |
| T9 | Battery | Meter in series, in playback | Average under 10 mA. If near 20 mA, light sleep is not working |
| T10 | Battery | Full charge, run until dark | Record the hours. Resting cell voltage at least 3.2 V |
| T11 | Battery | Plug in USB during a capture | Fails at once, then a flat dim glow |
| T12 | Battery | Diffusion strip over the LED board in a dark room | Pick the thinnest step with no visible hot spots. Set `top_wall` |

In T3, use a multimeter on battery power and no electrodes connected.

Set `LED_VF` from T2: at full brightness, measure across one LED at about 6 mA.

Paste recordings from T4 to T7 into the simulator. It runs the same detector, so a failed capture can be studied and fixed without the person there.
