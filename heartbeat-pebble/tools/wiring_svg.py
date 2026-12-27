"""Draws hardware/wiring.svg.   python tools/wiring_svg.py"""
import pathlib
o = []
C = dict(bat="#c0392b", gnd="#222", v33="#d9822b", sig="#2563a8", usb="#7a3fa0")
def box(x, y, w, h, title, sub="", dash=False):
    o.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="8" fill="#fff" stroke="#333" stroke-width="2"{" stroke-dasharray=\"7 5\"" if dash else ""}/>')
    o.append(f'<text x="{x+w/2}" y="{y+22}" text-anchor="middle" font-weight="700">{title}</text>')
    for i, s in enumerate(filter(None, sub.split("|"))):
        o.append(f'<text x="{x+w/2}" y="{y+42+i*18}" text-anchor="middle" font-size="13">{s}</text>')
def wire(c, *p): o.append(f'<polyline points="{" ".join(f"{a},{b}" for a, b in p)}" fill="none" stroke="{C[c]}" stroke-width="3" stroke-linejoin="round"/>')
def dot(c, x, y): o.append(f'<circle cx="{x}" cy="{y}" r="5" fill="{C[c]}"/>')
def text(x, y, s, a="start", size=13, c="#111"): o.append(f'<text x="{x}" y="{y}" text-anchor="{a}" font-size="{size}" fill="{c}">{s}</text>')
def res(x, y, label, side="right"):  # vertical resistor, 40 tall
    o.append(f'<rect x="{x-8}" y="{y}" width="16" height="40" fill="#fff" stroke="#333" stroke-width="2"/>')
    text(x + 14 if side == "right" else x - 14, y + 25, label, "start" if side == "right" else "end")
def gnd(x, y):
    wire("gnd", (x, y), (x, y + 12))
    for i, w in enumerate((14, 9, 4)): o.append(f'<line x1="{x-w}" x2="{x+w}" y1="{y+12+i*5}" y2="{y+12+i*5}" stroke="#222" stroke-width="2.5"/>')

# XIAO
box(470, 150, 220, 420, "XIAO ESP32-C3")
L = {"BAT+": 210, "D2 / GPIO4": 290, "5V": 390, "D3 / GPIO5": 470, "BAT-": 540}
R = {"D10 / GPIO10": 210, "3V3": 330, "GND": 370, "D4 / GPIO6": 410, "D5 / GPIO7": 450, "D6 / GPIO21": 490, "D7 / GPIO20": 530}
for n, y in L.items(): text(480, y + 5, n)
for n, y in R.items(): text(680, y + 5, n, "end")
text(580, 556, "D1 / GPIO3", "middle"); wire("sig", (580, 570), (580, 660), (860, 660))
# Battery and switch
box(30, 160, 170, 100, "LiPo cell", "500 mAh, protected|rated to charge at 500 mA")
box(260, 180, 90, 60, "Switch", "1 A or more")
wire("bat", (200, 210), (260, 210)); wire("bat", (350, 210), (470, 210)); dot("bat", 400, 210)
wire("gnd", (115, 260), (115, 540), (470, 540))
# LED supply up and over
wire("bat", (400, 210), (400, 60), (1120, 60))
text(410, 50, "Battery voltage after the switch")
# VBAT divider
res(400, 230, "220k", "left"); wire("bat", (400, 210), (400, 230)); wire("sig", (400, 270), (400, 300)); dot("sig", 400, 290)
wire("sig", (400, 290), (470, 290)); res(400, 300, "220k", "left"); gnd(400, 340)
wire("sig", (440, 290), (440, 305)); o.append('<path d="M428 305h24M428 313h24" stroke="#333" stroke-width="3"/>'); gnd(440, 313); text(424, 366, "100 nF")
# USB sense
wire("usb", (470, 390), (300, 390), (300, 410)); res(300, 410, "4.7k"); wire("sig", (300, 450), (300, 480)); dot("sig", 300, 470)
wire("sig", (300, 470), (470, 470)); res(300, 480, "6.8k"); gnd(300, 520)
# LEDs
for i, x in enumerate((900, 970, 1040, 1110)):
    wire("bat", (x, 60), (x, 80)); dot("bat", x, 60); res(x, 80, "100", "right")
    wire("sig", (x, 120), (x, 134))
    o.append(f'<path d="M{x-12} 134h24l-12 20z" fill="#ffe9a8" stroke="#333" stroke-width="2"/><path d="M{x-12} 155h24" stroke="#333" stroke-width="3"/>')
    wire("sig", (x, 155), (x, 175)); dot("sig", x, 175)
wire("sig", (900, 175), (1110, 175)); wire("sig", (1005, 175), (1005, 195)); text(1130, 148, "4 white LEDs")
box(925, 195, 160, 50, "AO3400A", "drain up, source down"); gnd(1005, 245)
wire("sig", (690, 210), (925, 210)); text(790, 200, "gate", "middle"); dot("sig", 850, 210); wire("sig", (850, 210), (850, 220)); res(850, 220, "100k", "left"); gnd(850, 260)
# Sensors
box(860, 310, 300, 150, "MAX30102 (recommended)")
for n, y in (("VIN", 345), ("GND", 370), ("SDA", 410), ("SCL", 445)): text(872, y + 5, n)
text(1010, 390, "I2C pull-ups must go", "middle"); text(1010, 408, "to 3.3 V, not 1.8 V", "middle")
wire("v33", (690, 330), (740, 330), (740, 345), (860, 345)); wire("gnd", (690, 370), (860, 370)); wire("sig", (690, 410), (860, 410)); wire("sig", (690, 450), (780, 450), (780, 445), (860, 445))
box(860, 500, 300, 215, "AD8232 (alternative, battery only)", dash=True)
for n, y in (("3.3V / GND: as above", 545), ("SDN", 580), ("LO+", 610), ("LO-  to D4, 3-electrode only", 635), ("OUTPUT", 660)): text(872, y + 5, n)
wire("sig", (690, 490), (800, 490), (800, 580), (860, 580)); wire("sig", (690, 530), (770, 530), (770, 610), (860, 610))
text(872, 700, "Fit one sensor at a time.")
text(30, 640, "Colours", size=15)
for i, (c, n) in enumerate((("bat", "battery"), ("v33", "3.3 V"), ("gnd", "ground"), ("usb", "USB 5 V"), ("sig", "signal"))):
    wire(c, (30, 662 + i * 20), (70, 662 + i * 20)); text(80, 667 + i * 20, n)
svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1240 770" font-family="Helvetica,Arial,sans-serif" font-size="15"><rect width="1240" height="770" fill="#faf8f5"/>{"".join(o)}</svg>'
(pathlib.Path(__file__).parent.parent / "hardware/wiring.svg").write_text(svg)
