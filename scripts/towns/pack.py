import runpy
import sys
from pathlib import Path

q = runpy.run_path("scripts/quantize-glbs.py")["quantize_glb"]
for path in sorted(Path("public/towns/").glob("*.glb")):
    if len(sys.argv) > 1 and path.stem not in sys.argv[1:]:
        continue
    s = q(path)
    print(path.stem, s["after"] // 1024, s["actions"])
