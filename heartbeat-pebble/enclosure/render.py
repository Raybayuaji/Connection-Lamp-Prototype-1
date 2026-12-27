"""Draws enclosure/section.png: the pebble cut open, with labelled components."""
import pathlib
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import PathPatch
from matplotlib.path import Path
import numpy as np
import pebble

NAMES = {"sensor": "Sensor", "chip": "", "battery": "Battery", "xiao": "XIAO", "usb": "USB-C",
         "led_pcb": "LED board", "led_a": "", "led_b": "", "led_c": "", "led_d": "", "switch": "Switch"}
fig, axes = plt.subplots(1, 2, figsize=(15, 4.6), gridspec_kw={"width_ratios": [60, 52]})
printed, solids, *_ = pebble.build("max30102")
views = [("Side, cut at y = 0 (LEDs at y = 10)", lambda m, d: m.translate((0, -d, 0)).rotate((90, 0, 0)), 0, False),
         ("End, cut at x = 0 (switch and XIAO further along)", lambda m, d: m.translate((-d, 0, 0)).rotate((0, 0, -90)).rotate((90, 0, 0)), 0, True)]
for ax, (title, turn, at, end) in zip(axes, views):
    for part, col in (("bottom", "#6b5560"), ("top", "#b79aa5"), ("tray", "#d8842f")):
        polys = turn(printed[part], at).slice(0).to_polygons()
        verts, codes = [], []
        for q in polys:
            q = np.array(q) * (1, -1)
            verts += [*q, q[0]]; codes += [Path.MOVETO] + [Path.LINETO] * (len(q) - 1) + [Path.CLOSEPOLY]
        ax.add_patch(PathPatch(Path(verts, codes), facecolor=col, edgecolor="none"))
    for name, m in solids.items():
        if end and name in ("usb", "switch"): continue
        d = {"led_a": 10, "led_b": 10}.get(name, 0) if not end else {"xiao": 10, "led_a": 10, "led_c": 10}.get(name, 0)
        polys = turn(m, d).slice(0).to_polygons()
        for q in polys:
            q = np.array(q) * (1, -1)
            ax.fill(q[:, 0], q[:, 1], facecolor="#dce9f5" if "led_" not in name else "#fff3b0", edgecolor="#234", lw=1)
            if NAMES[name]: ax.text(*(q.max(0) + q.min(0)) / 2, NAMES[name], ha="center", va="center", fontsize=11)
    ax.set_aspect("equal"); ax.autoscale_view(); ax.set_title(title); ax.set_xlabel("mm")
plt.tight_layout()
plt.savefig(pathlib.Path(__file__).parent / "section.png", dpi=130)
