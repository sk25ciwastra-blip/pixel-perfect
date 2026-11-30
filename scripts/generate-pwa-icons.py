"""Regenerate PWA icons from the Owner-provided 30 November 2026 logo.

Only development-time artifacts. Never queries Cloud or customer data.
Requires Pillow. The source is a white square snapshot of Owner's supplied
black wordmark with blue check badge; all words stay visible.
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "public/pwa/owner-logo-source-20261130.png"
OUT = ROOT / "public/pwa"
OUT.mkdir(parents=True, exist_ok=True)

logo = Image.open(SOURCE).convert("RGB")
# Remove visual white space in the source, not the letters/blue badge.
ink = logo.convert("L").point(lambda value: 255 if value < 230 else 0)
bounds = ink.getbbox()
if not bounds:
    raise SystemExit("Owner PWA logo is blank")
logo = logo.crop(bounds)

def generate(size: int, maskable: bool):
    canvas = Image.new("RGB", (size, size), (255, 255, 255))
    # Scale the horizontal wordmark larger than previous v1 (78% / 64%).
    # Maskable must fit the Android central safe area (diameter ~80%).
    max_width = round(size * (0.76 if maskable else 0.92))
    scale = min(max_width / logo.width, max_width / logo.height)
    display = logo.resize((round(logo.width * scale), round(logo.height * scale)), Image.Resampling.LANCZOS)
    canvas.paste(display, ((size-display.width)//2, (size-display.height)//2))
    return canvas.quantize(colors=8, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)

for name, size, maskable in (
    ("icon-192.png", 192, False),
    ("icon-512.png", 512, False),
    ("icon-maskable-512.png", 512, True),
):
    dest = OUT / name
    generate(size, maskable).save(dest, "PNG", optimize=True, compress_level=9)
    print(f"PWA_ICON_SIZE:{name}:{dest.stat().st_size}", flush=True)
