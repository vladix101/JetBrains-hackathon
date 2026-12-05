#!/usr/bin/env python3
"""Writes the art and the data of the Japan, Mountains and Motherboard arenas from their design
pages into frontend/public/assets/arena/. Run it again after replacing one of the pages."""

import base64
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "frontend" / "public" / "assets" / "arena"
IMAGES = {"bg": "", "clouds": "-clouds"}  # key in the page's DATA -> file name suffix

for name in ("japan", "mountains", "motherboard"):
    page = (HERE / f"{name}-arena.html").read_text(encoding="utf-8")
    # One line of plain JSON; it is parsed, never run.
    data = json.loads(re.search(r"^const DATA = (\{.*\});$", page, re.M).group(1))
    for key, suffix in IMAGES.items():
        if key in data:
            (OUT / f"{name}{suffix}.png").write_bytes(base64.b64decode(data.pop(key), validate=True))
    (OUT / f"{name}.json").write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")
