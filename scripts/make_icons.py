"""Generate the Folio Desk extension icons (requires Pillow)."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "public" / "icons"
SIZE = 512
SCALE = 4


def rounded_mask(size: int, radius: int) -> Image.Image:
    mask = Image.new("L", (size * SCALE, size * SCALE), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, size * SCALE - 1, size * SCALE - 1), radius * SCALE, fill=255
    )
    return mask.resize((size, size), Image.LANCZOS)


def make_icon(size: int) -> Image.Image:
    w = SIZE
    bg = Image.new("RGB", (w, w), "#3949ab")
    px = bg.load()
    # Diagonal gradient: indigo -> cyan.
    for y in range(w):
        for x in range(w):
            t = min(1.0, max(0.0, (x * 0.55 + y * 0.45) / w))
            r = int(74 + (14 - 74) * t)
            g = int(63 + (165 - 63) * t)
            b = int(184 + (233 - 184) * t)
            px[x, y] = (r, g, b)
    draw = ImageDraw.Draw(bg)
    # Soft decorative glow.
    glow = Image.new("RGBA", (w, w), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((-120, -180, 420, 380), fill=(255, 255, 255, 22))
    gd.ellipse((240, 250, 720, 700), fill=(255, 255, 255, 18))
    bg = Image.alpha_composite(bg.convert("RGBA"), glow)

    draw = ImageDraw.Draw(bg)
    # Folder back/tab.
    draw.rounded_rectangle((92, 128, 268, 214), radius=24, fill=(255, 255, 255, 230))
    # Folder body.
    draw.rounded_rectangle((78, 168, 434, 414), radius=34, fill=(255, 255, 255, 250))
    # Inner gradient fold accent (kept simple so it reads at 16 px).
    draw.rounded_rectangle((112, 206, 400, 378), radius=18, fill=(238, 243, 255, 255))
    # Text lines.
    line_color = (64, 65, 150, 255)
    for i, width in enumerate((210, 164, 118)):
        y = 248 + i * 40
        draw.rounded_rectangle((144, y, 144 + width, y + 16), radius=8, fill=line_color)

    icon = bg.resize((size, size), Image.LANCZOS)
    mask = rounded_mask(size, int(112 * size / w))
    icon.putalpha(mask)
    return icon


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for size in (16, 32, 48, 128):
        make_icon(size).save(OUT / f"icon-{size}.png")
    print("Icons written to", OUT)


if __name__ == "__main__":
    main()
