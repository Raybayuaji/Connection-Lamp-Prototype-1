"""Runtime model for the pebble. Uses the real light curve from pebble_config.h.

    python tools/power_model.py

Everything here is arithmetic on datasheet or assumed figures, not a measurement.
"""
import math, pathlib, re

text = (pathlib.Path(__file__).parent.parent / "firmware/include/pebble_config.h").read_text()
C = {m[1]: float(m[2]) for m in re.finditer(r"constexpr \w+\s+(\w+)\s*=\s*([-\d.]+)f?;", text)}

CELL_MAH = 500
USABLE = 0.85  # assumed: stop at 3.30 V, real capacity below label, ageing


def thump(ms, attack, decay):
    if ms <= 0: return 0
    if ms < attack: return 0.5 - 0.5 * math.cos(math.pi * ms / attack)
    d = (ms - attack) / decay
    return (1 + d) * math.exp(-d)


def duty(bpm):
    """Average LED current as a fraction of full brightness, over one beat."""
    iv = 60000 / bpm
    k = min(1, iv / C["SQUEEZE_BELOW_MS"])
    gap = min(max(C["DUB_DELAY_FRAC"] * iv, C["DUB_DELAY_MIN_MS"]), C["DUB_DELAY_MAX_MS"])
    total = 0
    for ms in range(int(iv)):
        v = 0
        for b in (0, 1):
            t = ms + b * iv
            lub = C["LUB_PEAK"] * thump(t, C["LUB_ATTACK_MS"] * k, C["LUB_DECAY_MS"] * k)
            dub = C["DUB_PEAK"] * thump(t - gap, C["DUB_ATTACK_MS"] * k, C["DUB_DECAY_MS"] * k)
            v = 1 - (1 - v) * (1 - lub) * (1 - dub)
        total += ((C["EMBER"] + (1 - C["EMBER"]) * v) * C["MASTER"]) ** C["GAMMA"]
    return total / int(iv)


# Board current with the light off, mA from the cell.
BOARD = [
    ("Awake at 80 MHz, CPU idle", 13.0, "ESP32-C3 datasheet, modem-sleep table, 80 MHz idle"),
    ("Awake at 80 MHz, all clocks on", 22.0, "same table, 80 MHz running"),
    ("Light sleep, pessimistic", 4.0, "Seeed's board figure, Wi-Fi light sleep"),
    ("Light sleep, optimistic", 1.0, "assumed: chip 0.13 mA + PWM clock + 5% awake"),
]


def hours(board, led): return CELL_MAH * USABLE / (board + led)


if __name__ == "__main__":
    full = 4 * C["LED_TARGET_MA"]
    print(f"LEDs at constant full brightness: {full:.0f} mA -> {CELL_MAH / full:.1f} h, with nothing else on\n")
    print("Pulse duty   " + "  ".join(f"{b} BPM {100 * duty(b):4.1f}% = {full * duty(b):.1f} mA" for b in (45, 70, 120, 180)))
    print(f"\nRuntime from {CELL_MAH} mAh at {USABLE:.0%} usable\n")
    print(f"{'Board state':34}{'mA':>6}{'45 BPM':>9}{'70 BPM':>9}{'120 BPM':>9}{'180 BPM':>9}")
    for name, mA, src in BOARD:
        print(f"{name:34}{mA:6.1f}" + "".join(f"{hours(mA, full * duty(b)):7.0f} h" for b in (45, 70, 120, 180)))
    led = full * duty(70)
    print(f"\n4 addressable LEDs add 1.6-4 mA idle all the time (0.4-1 mA each). At 70 BPM and 4 mA board:")
    print(f"   plain {hours(4, led):.0f} h, addressable {hours(4 + 4, led):.0f} to {hours(4 + 1.6, led):.0f} h")
