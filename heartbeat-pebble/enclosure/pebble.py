"""Parametric pebble enclosure.

    pip install manifold3d numpy trimesh
    python enclosure/pebble.py            writes STL files to enclosure/stl
    python enclosure/pebble.py --check    only checks that everything fits

Change numbers in P or PARTS and run again. The script refuses to write files
if any component touches the shell, the tray or another component.

Axes: x = long side (USB at +x, switch at -x), y = width, z = up. z=0 is the seam.
All lengths in mm. Dimensions marked (?) are typical, not verified: measure yours.
"""
import math, pathlib, sys
import numpy as np
from manifold3d import Manifold, Mesh

P = dict(
    length=60, width=52, height=31,
    plump_plan=2.6, plump_side=2.7,   # 2 = ellipse, higher = squarer
    wall=2.0, top_wall=1.6,           # thinner top glows more evenly
    flat=0.8,                         # shaved off the bottom so it sits still
    clear=0.4,                        # air around the sensor board
    lip=2.0, lip_wall=1.0, lip_gap=0.2,
    screw_y=20.6, boss_d=6.2, screw_hole=2.3, screw_pilot=1.7, screw_head=4.0,
    tray_z=-3.0, tray_t=1.0,
    usb_w=13.0, usb_h=7.6,            # room for the plug's plastic body, not just the socket
    switch_travel_w=5.5, switch_slot_h=2.6,
    window_w=7.6, window_h=5.2, window_flare=3.0,
    contact_d=10.4, contact_depth=1.0, contact_hole=3.4,  # M3 stainless screw + 10 mm washer
)

# name: (size x, y, z), (centre x, y), bottom z
PARTS = {
    "sensor":  ((20.6, 15.6, 2.2), (0, 0), None),        # MAX30102 breakout (?), set below
    "battery": ((37.0, 30.5, 5.5), (0, 0), -9.2),        # 503035 with protection board
    "xiao":    ((21.0, 17.8, 4.6), (15.3, 0), -1.9),     # Seeed: 21 x 17.8. Height (?)
    "led_pcb": ((34.0, 28.0, 1.2), (-2, 0), 4.6),        # cut from perfboard
    "led_a":   ((3.5, 2.8, 1.9), (10, 10), 5.8),         # 3528 white LEDs
    "led_b":   ((3.5, 2.8, 1.9), (-14, 10), 5.8),
    "led_c":   ((3.5, 2.8, 1.9), (10, -10), 5.8),
    "led_d":   ((3.5, 2.8, 1.9), (-14, -10), 5.8),
    "switch":  ((3.6, 8.7, 3.8), (-23.6, 0), -1.0),      # SS12D00 slide switch on its side
}
# The stock AD8232 breakout is 35.56 x 27.94 (SparkFun board file) and does NOT fit
# under the battery. This is the largest board that does, so the electrode version
# needs its own small PCB.
AD8232 = ((25.0, 18.0, 3.0), (0, 0), -12.5)
CHIP_H = 1.55         # MAX30102 package height, datasheet
CHIP_BELOW = 0.5      # lens sits this far under the outer surface
USB_OVERHANG = 1.3    # USB socket past the board edge (?)


def stone(l, w, h, floor=None):
    a, b, c = l / 2, w / 2, h / 2
    n, m = P["plump_plan"], P["plump_side"]
    pts = []
    for v in np.linspace(-math.pi / 2, math.pi / 2, 61):
        cz = math.copysign(abs(math.sin(v)) ** (2 / m), v)
        r = abs(math.cos(v)) ** (2 / m)
        for u in np.linspace(0, 2 * math.pi, 144, endpoint=False):
            cu, su = math.cos(u), math.sin(u)
            pts.append((a * r * math.copysign(abs(cu) ** (2 / n), cu),
                        b * r * math.copysign(abs(su) ** (2 / n), su), c * cz))
    s = Manifold.hull_points(np.array(pts))
    return s if floor is None else s.trim_by_plane((0, 0, 1), floor)


def box(sx, sy, sz, cx=0, cy=0, z=0):
    return Manifold.cube((sx, sy, sz), True).translate((cx, cy, z + sz / 2))


def rod(d, z0, z1, x=0, y=0, d2=None):
    return Manifold.cylinder(z1 - z0, d / 2, (d2 or d) / 2, 48).translate((x, y, z0))


def slab(z0, z1):
    return box(200, 200, z1 - z0, z=z0)


def slot_x(w, h, x0, x1, z):
    """Rounded opening running along x."""
    r = min(w, h) / 2 - 0.01
    c = Manifold.cylinder(abs(x1 - x0), r, r, 48, True).rotate((0, 90, 0))
    pts = [c.translate(((x0 + x1) / 2, sy * (w / 2 - r), z + sz * (h / 2 - r))) for sy in (-1, 1) for sz in (-1, 1)]
    return Manifold.batch_hull(pts)


def build(sensor="max30102"):
    p, half = P, P["height"] / 2
    base = -half + p["flat"]
    outer = stone(p["length"], p["width"], p["height"], base)
    inner = stone(p["length"] - 2 * p["wall"], p["width"] - 2 * p["wall"], p["height"] - 2 * p["top_wall"], base + p["wall"])

    parts = dict(PARTS)
    pcb_z = base + CHIP_BELOW + CHIP_H
    size, at, _ = parts["sensor"]
    parts["sensor"] = (size, at, pcb_z)
    solids = {k: box(*s, *c, z) for k, (s, c, z) in parts.items()}
    xs, xc, xz = parts["xiao"]
    edge = xc[0] + xs[0] / 2
    usb_z = xz + 1.1 + 1.6
    solids["usb"] = box(USB_OVERHANG + 0.01, 9.0, 3.2, edge + USB_OVERHANG / 2, 0, usb_z - 1.6)
    sw_s, sw_c, sw_z = parts["switch"]
    lever_z = sw_z + sw_s[2] / 2

    # Openings
    usb = slot_x(p["usb_w"], p["usb_h"], edge + USB_OVERHANG - 0.3, 60, usb_z)
    swx = sw_c[0] - sw_s[0] / 2
    lever = slot_x(p["switch_travel_w"], p["switch_slot_h"], -60, swx + 0.5, lever_z)
    lever += slot_x(p["switch_travel_w"] + 5, p["switch_slot_h"] + 5, -60, -p["length"] / 2 + 1.0, lever_z)
    openings = usb + lever

    shell = outer - inner
    bottom = shell ^ slab(-100, 0)
    top = shell ^ slab(0, 100)

    # Lip: grows from the bottom half into the top half.
    g = p["wall"] + p["lip_gap"]
    ring = stone(p["length"] - 2 * g, p["width"] - 2 * g, p["height"] - 2 * p["top_wall"]) \
        - stone(p["length"] - 2 * g - 2 * p["lip_wall"], p["width"] - 2 * g - 2 * p["lip_wall"], p["height"] - 2 * p["top_wall"])
    root = ring ^ slab(-2.0, p["lip"])
    # Fuse the part below the seam to the wall.
    root += (inner - stone(p["length"] - 2 * g - 2 * p["lip_wall"], p["width"] - 2 * g - 2 * p["lip_wall"], p["height"] - 2 * p["top_wall"])) ^ slab(-2.0, 0)
    root -= box(sw_s[0] + 6, sw_s[1] + 2, 20, sw_c[0] - 1, 0, -10)
    root -= box(20, xs[1] + 1.2, 20, edge, 0, -10)

    tray_top = p["tray_z"] + p["tray_t"]
    in_bottom = inner ^ slab(-100, 0)
    for sy in (-1, 1):
        y = sy * p["screw_y"]
        root -= rod(p["boss_d"] + 0.8, -3, 20, 0, y)
        bottom += rod(p["boss_d"], -half, p["tray_z"], 0, y) ^ (in_bottom + bottom)
        top += rod(p["boss_d"], tray_top + 0.1, half, 0, y) ^ (inner ^ slab(tray_top + 0.1, 100)) 
    posts = [(-22.3, 0), (22.3, 0)]
    for x, y in posts:
        bottom += rod(3.4, -half, p["tray_z"], x, y) ^ (in_bottom + bottom)
    bottom += root ^ outer
    for sy in (-1, 1):
        y = sy * p["screw_y"]
        bottom -= rod(p["screw_hole"], -half, 0, 0, y) + rod(p["screw_head"], -half - 1, -7.0, 0, y)
        top -= rod(p["screw_pilot"], -5, 8.5, 0, y)

    c = p["clear"]
    if sensor == "max30102":
        s, at, z = parts["sensor"]
        pad = (box(s[0] + 3, s[1] + 3, 10, *at, base) ^ slab(base, pcb_z)) ^ outer          # flat seat
        fence = box(s[0] + 2 * c + 2, s[1] + 2 * c + 2, 1.8, *at, pcb_z) - box(s[0] + 2 * c, s[1] + 2 * c, 9, *at, pcb_z)
        bottom += (pad + fence) ^ outer
        w, h, f = p["window_w"], p["window_h"], p["window_flare"]
        hole = box(w, h, 20, *at, base - 5)
        flare = Manifold.batch_hull([box(w, h, 0.01, *at, base + 1.3), box(w + 2 * f, h + 2 * f, 0.01, *at, base - 0.01)])
        bottom -= hole + flare
        solids["chip"] = box(5.6, 3.3, CHIP_H, *at, pcb_z - CHIP_H)
    else:
        del solids["sensor"]
        s, at, z = AD8232
        solids["ad8232"] = box(*s, *at, z)
        for sy in (-1, 1):  # one contact per long side, one hand each
            y, zc = sy * p["width"] / 2, -6.0
            n = Manifold.cylinder(30, p["contact_hole"] / 2, p["contact_hole"] / 2, 48, True).rotate((90, 0, 0)).translate((-13, y, zc))
            face = Manifold.cylinder(20, p["contact_d"] / 2, p["contact_d"] / 2, 64).rotate((-90 * sy, 0, 0)).translate((-13, y - sy * 2.4, zc))
            seat = Manifold.cylinder(1.6, p["contact_d"] / 2 + 1, p["contact_d"] / 2 + 1, 64).rotate((-90 * sy, 0, 0)).translate((-13, y - sy * 4.0, zc))
            bottom = (bottom + (seat ^ outer ^ slab(-100, 0))) - n - face

    bottom -= openings
    top -= openings

    # Tray: carries the XIAO and LED board, keeps their solder joints off the battery.
    q = p["wall"] + p["lip_gap"] + p["lip_wall"] + 0.4
    tray = stone(p["length"] - 2 * q, p["width"] - 2 * q, p["height"] - 4) ^ slab(p["tray_z"], tray_top)
    tray -= box(9, 14, 5, -25.5, 0, -5)                      # wires past the switch
    tray -= box(5, 12, 5, -12, 0, -5)                        # wires up from battery and sensor
    for sy in (-1, 1):
        tray -= rod(p["screw_hole"], -10, 10, 0, sy * p["screw_y"])
        rail = box(xs[0] - 4, 1.2, 2.0, xc[0] - 1, sy * (xs[1] / 2 + 0.25 + 0.6), tray_top - 0.01)
        tray += rail
        for x in (-16, 12):
            y = sy * 12.2
            tray += rod(3.4, tray_top - 0.01, parts["led_pcb"][2] - 0.05, x, y)
            tray -= rod(p["screw_pilot"], tray_top, 20, x, y)
    stop = box(1.2, 10, 2.0, xc[0] - xs[0] / 2 - 0.9, 0, tray_top - 0.01)
    tray += stop
    printed = {"top": top, "bottom": bottom, "tray": tray}
    plug = slot_x(12.0, 6.6, edge + USB_OVERHANG, edge + USB_OVERHANG + 20, usb_z)
    return printed, solids, plug, outer, inner


def check(printed, solids, plug, outer, inner, label):
    bad = []
    for a, A in printed.items():
        if A.status().name != "NoError" or A.volume() <= 0: bad.append(f"{a} is not a valid solid")
        n = len(A.decompose())
        if n != 1: bad.append(f"{a} is in {n} loose pieces")
        for b, B in solids.items():
            if b in ("battery", "xiao", "led_pcb"):  # demand side clearance, not just "not touching"
                B = Manifold.batch_hull([B.translate((x, y, 0)) for x in (-0.25, 0.25) for y in (-0.25, 0.25)])
            v = (A ^ B).volume()
            if v > 0.05: bad.append(f"{b} hits the {a} ({v:.1f} mm3)")
        v = (A ^ plug).volume()
        if v > 0.05: bad.append(f"USB plug hits the {a} ({v:.1f} mm3)")
    names = list(printed)
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            v = (printed[a] ^ printed[b]).volume()
            if v > 0.05: bad.append(f"{a} overlaps {b} ({v:.1f} mm3)")
    names = [n for n in solids if n not in ("usb", "chip")]
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            v = (solids[a] ^ solids[b]).volume()
            if v > 0.05: bad.append(f"{a} overlaps {b} ({v:.1f} mm3)")
    for b, B in solids.items():
        if b in ("chip",): continue
        v = (B - inner).volume()
        if v > 0.05 and b not in ("sensor", "usb"): bad.append(f"{b} sticks out of the cavity ({v:.1f} mm3)")
    lo, hi = np.array(outer.bounding_box()[:3]), np.array(outer.bounding_box()[3:])
    print(f"{label}: {' x '.join(f'{d:.1f}' for d in hi - lo)} mm, " + ("everything fits" if not bad else "PROBLEMS"))
    for b in bad: print("   -", b)
    return not bad


def coupon():
    """Four wall thicknesses in one strip: hold it over an LED and pick one."""
    out = Manifold()
    for i, t in enumerate((1.2, 1.6, 2.0, 2.4)):
        out += box(18.01, 25, t, 18 * i, 0, 0)
    return out


def save(m, path):
    import trimesh
    mesh = m.to_mesh()
    t = trimesh.Trimesh(mesh.vert_properties[:, :3], mesh.tri_verts, process=True)
    assert t.is_watertight, path
    t.export(path)
    print("  wrote", path.name, f"{abs(t.volume) / 1000:.1f} cm3")


if __name__ == "__main__":
    out = pathlib.Path(__file__).parent / "stl"
    ok = True
    for s in ("max30102", "ad8232"):
        r = build(s)
        ok &= check(*r, s)
        if ok and "--check" not in sys.argv:
            printed = r[0]
            save(printed["bottom"], out / f"pebble_bottom_{s}.stl")
            if s == "max30102":
                save(printed["top"], out / "pebble_top.stl")
                save(printed["tray"], out / "pebble_tray.stl")
                save(coupon(), out / "diffusion_test_strip.stl")
    sys.exit(0 if ok else 1)
