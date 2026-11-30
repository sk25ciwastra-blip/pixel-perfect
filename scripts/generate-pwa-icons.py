"""Build B25 Management PWA icons from the Owner-approved WHITE/GOLD 3D badge.

Exact approved design: matte white rounded plaque, metallic gold border,
black Baturaden 25 / Homestay and MANAGEMENT text, blue verified badge.
Outer region MUST remain transparent, never a solid black square.
Development-time only; no application, network, Cloud or customer data.
Requires Pillow 11.3.0. Source checked by SHA-256 first.
"""
from pathlib import Path
import hashlib
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "public/pwa/b25-owner-whitegold-final-source.webp"
EXPECTED_SHA256 = "3fa0e9cfe42e40a883a28b5a58ab9744d74ceff0783acc3c295f6f16569b79af"
OUT = ROOT / "public/pwa"

if hashlib.sha256(SOURCE.read_bytes()).hexdigest() != EXPECTED_SHA256:
    raise SystemExit("Owner-approved white-gold image SHA-256 differs; stop.")

art = Image.open(SOURCE).convert("RGBA")
if art.size != (256, 250):
    raise SystemExit("Unexpected approved white-gold icon source dimensions")

for filename, size, ratio in (
    ("icon-192.png", 192, .92),
    ("icon-512.png", 512, .92),
    ("icon-maskable-512.png", 512, .76),
):
    # Explicit transparency outside the gold-framed plaque is Owner's decision.
    canvas = Image.new("RGBA", (size, size), (255, 255, 255, 0))
    side = round(size * ratio)
    # Force square only for the launcher canvas; pre-approved logo itself is square-ish.
    face = art.resize((side, side), Image.Resampling.LANCZOS)
    canvas.alpha_composite(face, ((size - side) // 2, (size - side) // 2))
    output = OUT / filename
    canvas.save(output, format="PNG", optimize=True, compress_level=9)
    with Image.open(output) as check:
        if check.format != "PNG" or check.size != (size, size):
            raise SystemExit(f"Invalid B25 PNG: {filename}")
        if check.convert("RGBA").getpixel((0, 0))[3] != 0:
            raise SystemExit(f"Dark outer tile detected or no alpha: {filename}")
    print(f"PASS white-gold transparent B25 icon: {filename} ({size}x{size})")
