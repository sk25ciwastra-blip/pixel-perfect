"""Build approved B25 Management launcher icons (Owner 30 Nov 2026).

Source is the black-gold 3D logo selected by Owner, never a new design.
Only development assets. No network, database or application data.
Requires Pillow. On CI the source WebP is verified before regenerating PNG.
"""
from pathlib import Path
import hashlib
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "public/pwa/b25-owner-3d-approved-source.webp"
EXPECTED_SHA256 = "94b3fbb7274db49f599306120efdd2c1275c95f132dc879d3111df817ec03d05"
OUT = ROOT / "public/pwa"

if hashlib.sha256(SOURCE.read_bytes()).hexdigest() != EXPECTED_SHA256:
    raise SystemExit("B25 approved icon source checksum mismatch")

art = Image.open(SOURCE).convert("RGB")
if art.size != (320, 320):
    raise SystemExit("B25 approved icon source dimensions unexpected")

for filename, size, ratio in (
    ("icon-192.png", 192, 1.0),
    ("icon-512.png", 512, 1.0),
    ("icon-maskable-512.png", 512, .76),
):
    canvas = Image.new("RGB", (size, size), (16, 16, 18))
    side = round(size * ratio)
    im = art.resize((side, side), Image.Resampling.LANCZOS)
    canvas.paste(im, ((size - side) // 2, (size - side) // 2))
    output = OUT / filename
    canvas.save(output, format="PNG", optimize=True, compress_level=9)
    with Image.open(output) as test:
        if test.size != (size, size) or test.format != "PNG":
            raise SystemExit(f"B25 PWA icon invalid: {filename}")
    print(f"PASS B25 PWA icon: {filename} ({size}x{size})")
