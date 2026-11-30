"""Generate the Owner-approved B25 Management PWA icons.

30 November decision: black embossed B25 + house/bed, blue badge anchored to 5,
small MANAGEMENT caption, pure white full background, NO gold, NO extra frame.
Android performs the outer rounded-square mask; artwork has central margins.
The approved wordmark was adapted from the Owner-confirmed 3D icon without
the second embossed tile silhouette that previously caused double framing.
No DB, Cloud, operational state, network or credentials.
"""
from pathlib import Path
import hashlib
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "public/pwa/b25-owner-approved-monochrome-3d.webp"
EXPECTED_SHA256 = "ddfdcd3916fbe2371fcecd105825640cf4b025750ff9ea54f6ae9c71408d07d0"
OUT = ROOT / "public/pwa"
if hashlib.sha256(SOURCE.read_bytes()).hexdigest() != EXPECTED_SHA256:
    raise SystemExit("Owner-approved B25 icon source checksum mismatch")

art = Image.open(SOURCE).convert("RGB")
if art.size != (224, 209):
    raise SystemExit("Unexpected B25 source dimensions")

for filename, size, fill_ratio in (
    ("icon-192.png", 192, .90),
    ("icon-512.png", 512, .90),
    ("icon-maskable-512.png", 512, .74),
):
    width = round(size * fill_ratio)
    height = round(width * art.height / art.width)
    canvas = Image.new("RGBA", (size, size), (255, 255, 255, 255))
    logo = art.resize((width, height), Image.Resampling.LANCZOS)
    canvas.paste(logo, ((size - width) // 2, (size - height) // 2))
    dest = OUT / filename
    canvas.save(dest, format="PNG", optimize=True, compress_level=9)
    with Image.open(dest) as check:
        if check.format != "PNG" or check.size != (size, size):
            raise SystemExit(f"Invalid PNG dimensions: {filename}")
        rgba = check.convert("RGBA")
        if rgba.getpixel((0, 0)) != (255, 255, 255, 255):
            raise SystemExit(f"Not full-white edge: {filename}")
        if rgba.getpixel((size-1, size-1)) != (255, 255, 255, 255):
            raise SystemExit(f"Bottom right not full white: {filename}")
    print(f"PASS B25 icon: {filename} {size}x{size}")
