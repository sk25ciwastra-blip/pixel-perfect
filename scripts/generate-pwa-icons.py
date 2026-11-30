"""Render Android PWA launcher icons without the unwanted double frame.

Owner final UI decision (30 Nov): no metallic gold outer border, no extra
rounded white plaque inside Android's launcher mask. Enlarged B25 wordmark,
visible dark embossed shadows, original blue check, full-bleed white canvas.

Uses the *already committed* Owner-approved 2026-11-30 white/gold source,
cropping ONLY its inner wordmark and preserving source lettering. No network,
customer records, Cloud, operational code or other branded assets.
"""
from pathlib import Path
import hashlib
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "public/pwa/b25-owner-whitegold-final-source.webp"
EXPECTED_SHA256 = "3fa0e9cfe42e40a883a28b5a58ab9744d74ceff0783acc3c295f6f16569b79af"
OUT = ROOT / "public/pwa"

if hashlib.sha256(SOURCE.read_bytes()).hexdigest() != EXPECTED_SHA256:
    raise SystemExit("Approved Owner source hash mismatch")

source = Image.open(SOURCE).convert("RGB")
if source.size != (256, 250):
    raise SystemExit("Unexpected Owner source dimensions")

# Remove entire outer gold border and internal rounded white plaque.
# Coordinates refer to the verified 256x250 source image.
face = source.crop((29, 79, 228, 166))
# Separate original black/silver/blue lettering and embossed detail from
# its off-white photographic background, so the new canvas is uniform.
ink_alpha = Image.new("L", face.size)
ink_alpha.putdata([
    min(255, max(0, int((235 - min(pixel)) * 3)))
    for pixel in face.getdata()
])

for name, size, width_ratio in (
    ("icon-192.png", 192, .93),
    ("icon-512.png", 512, .93),
    ("icon-maskable-512.png", 512, .78),
):
    width = round(size * width_ratio)
    height = round(width * face.height / face.width)
    image = face.resize((width, height), Image.Resampling.LANCZOS)
    alpha = ink_alpha.resize((width, height), Image.Resampling.LANCZOS)

    # Full-bleed WHITE: Android owns the outside launcher silhouette.
    # No border, rounded inner tile, black frame, or transparent corners.
    canvas = Image.new("RGBA", (size, size), (255, 255, 255, 255))
    x, y = (size - width) // 2, (size - height) // 2

    shadow = Image.new("L", (size, size), 0)
    shadow.paste(alpha, (x + max(1, size // 170), y + max(1, size // 130)))
    shadow = shadow.filter(ImageFilter.GaussianBlur(max(.5, size / 300)))
    shadow = shadow.point(lambda value: int(value * .35))
    depth = Image.new("RGBA", (size, size), (50, 50, 50, 255))
    canvas.paste(depth, (0, 0), shadow)
    canvas.paste(image, (x, y), alpha)

    out = OUT / name
    canvas.save(out, format="PNG", optimize=True, compress_level=9)
    with Image.open(out) as verify:
        if verify.format != "PNG" or verify.size != (size, size):
            raise SystemExit(f"Invalid PWA PNG dimensions: {name}")
        if verify.convert("RGBA").getpixel((0, 0)) != (255, 255, 255, 255):
            raise SystemExit(f"PWA icon must have WHITE full bleed: {name}")
        if verify.convert("RGBA").getpixel((size - 1, size - 1)) != (255, 255, 255, 255):
            raise SystemExit(f"Unexpected dark or translucent outer corner: {name}")
    print(f"PASS borderless embossed PWA: {name} {size}x{size}")
