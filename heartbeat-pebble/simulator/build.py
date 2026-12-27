"""Rebuild index.html from the firmware sources.   pip install ziglang; python build.py"""
import base64, pathlib, subprocess, sys, tempfile

here = pathlib.Path(__file__).parent
fw = here.parent / "firmware"
core = fw / "lib/pebble_core/src"
with tempfile.TemporaryDirectory() as tmp:
    out = pathlib.Path(tmp) / "sim.wasm"
    subprocess.run([sys.executable, "-m", "ziglang", "c++", "-target", "wasm32-wasi",
                    "-mexec-model=reactor", "-Os", "-s", "-std=gnu++17", "-fno-exceptions",
                    "-fno-rtti", f"-I{fw/'include'}", f"-I{core}", str(here / "src/sim.cpp"),
                    *map(str, sorted(core.glob("*.cpp"))), "-o", str(out)], check=True)
    wasm = base64.b64encode(out.read_bytes()).decode()
page = (here / "src/page.html").read_text()
(here / "index.html").write_text(page.replace("@@WASM@@", wasm))
print("wrote simulator/index.html")
