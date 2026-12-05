"""Draw the NOMAD home-screen icons from the same pixel grid as the sidebar logo (NomadLogo.tsx).

    python scripts/generate_icons.py

Writes frontend/public/apple-touch-icon.png (180×180) and icon-512.png (512×512).
Hard pixel edges (no smoothing), full-bleed square: iOS rounds the corners itself.
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "frontend" / "public"

# Colours of the Retro arcade app (frontend/src/index.css, NomadLogo.tsx)
TILE = "#14123A"     # card navy
RING = "#F4F1E8"     # cream text colour: the broken ring
BAR = "#FF8A1F"      # orange accent: the bar

GRID = 18            # 14×14 logo plus a 2-cell margin on each side
OFFSET = 2
RING_CELLS = [(4, 1, 6, 2), (2, 3, 2, 2), (1, 5, 2, 4), (2, 9, 2, 2), (4, 11, 6, 2)]   # x, y, w, h (logo grid)
BAR_CELLS = [(11, 4, 2, 6)]


def draw(size: int) -> Image.Image:
    img = Image.new("RGB", (size, size), TILE)
    d = ImageDraw.Draw(img)
    cell = size / GRID
    for cells, colour in ((RING_CELLS, RING), (BAR_CELLS, BAR)):
        for x, y, w, h in cells:
            box = [round((x + OFFSET) * cell), round((y + OFFSET) * cell),
                   round((x + OFFSET + w) * cell) - 1, round((y + OFFSET + h) * cell) - 1]
            d.rectangle(box, fill=colour)
    return img


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, size in (("apple-touch-icon.png", 180), ("icon-512.png", 512)):
        draw(size).save(OUT / name, optimize=True)
        print(f"{OUT / name} ({size}×{size})")


if __name__ == "__main__":
    main()
