"""Generates AllTokens Copilot Provider branding in the AllTokens visual style.

Palette and typography follow alltokens.ru: brand blue #0070F3, deep navy
backgrounds (#020618 -> #0B1B33), light blue accents, Geist-like geometry.
The mark is the AllTokens "A" from their logo, rendered from its SVG path data.

Usage: python tools/make-branding.py
"""
import re
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]

BLUE = (0, 112, 243)          # #0070F3
BLUE_LIGHT = (0, 165, 239)    # #00A5EF
CYAN = (0, 210, 239)          # #00D2EF
NAVY_TOP = (2, 6, 24)         # #020618
NAVY_BOTTOM = (11, 27, 51)    # #0B1B33
TEXT = (241, 245, 249)
MUTED = (148, 163, 184)

SEGOE = "C:/Windows/Fonts/segoeui.ttf"
SEGOE_SEMIBOLD = "C:/Windows/Fonts/seguisb.ttf"
SEGOE_BOLD = "C:/Windows/Fonts/segoeuib.ttf"

# AllTokens logo mark: three SVG paths, viewBox 0 0 62 54.
MARK_PATHS = [
    "M20.9805 18.319L10.4396 0H22.7758L31.0672 14.3544L39.2594 0H51.4879L41.0195 18.319H20.9805Z",
    "M41.0195 18.319H62L55.8319 29.0387L39.336 29.0316L47.5901 43.369L41.4759 54L31.0672 35.681L41.0195 18.319Z",
    "M20.9805 18.319H0L6.16812 29.0387L22.664 29.0316L14.4099 43.369L20.5241 54L31.0672 35.681L20.9805 18.319Z",
]


def font(path, size):
    return ImageFont.truetype(path, size)


def parse_path(d):
    """Parses the absolute M/L/H/V/Z path subset used by the logo."""
    tokens = re.findall(r"[MLHVZmlhvz]|-?\d*\.?\d+", d)
    polygons, current, x, y = [], [], 0.0, 0.0
    command = None

    def number(index):
        return float(tokens[index])

    i = 0
    while i < len(tokens):
        token = tokens[i]
        if token in "MLHVZ":
            command = token
            i += 1
            if command == "Z":
                if current:
                    polygons.append(current)
                    current = []
                continue
            if command == "M":
                if current:
                    polygons.append(current)
                x, y = number(i), number(i + 1)
                i += 2
                current = [(x, y)]
            elif command == "L":
                x, y = number(i), number(i + 1)
                i += 2
                current.append((x, y))
            elif command == "H":
                x = number(i)
                i += 1
                current.append((x, y))
            elif command == "V":
                y = number(i)
                i += 1
                current.append((x, y))
        else:
            if command in ("M", "L"):
                x, y = number(i), number(i + 1)
                i += 2
                current.append((x, y))
            elif command == "H":
                x = number(i)
                i += 1
                current.append((x, y))
            elif command == "V":
                y = number(i)
                i += 1
                current.append((x, y))
    if current:
        polygons.append(current)
    return polygons


def mark_mask(size, box, supersample=4):
    """White-on-transparent mask of the AllTokens mark fitted into box."""
    left, top, width, height = box
    hi = size * supersample
    mask = Image.new("L", (hi, hi), 0)
    draw = ImageDraw.Draw(mask)
    scale = min(width / 62.0, height / 54.0) * supersample
    offset_x = (left + (width - 62 * scale / supersample) / 2) * supersample
    offset_y = (top + (height - 54 * scale / supersample) / 2) * supersample
    for path in MARK_PATHS:
        for polygon in parse_path(path):
            points = [(offset_x + px * scale, offset_y + py * scale) for px, py in polygon]
            draw.polygon(points, fill=255)
    return mask.resize((size, size), Image.LANCZOS)


def vertical_gradient(size, top, bottom):
    width, height = size
    image = Image.new("RGB", size, top)
    draw = ImageDraw.Draw(image)
    for y in range(height):
        ratio = y / max(1, height - 1)
        color = tuple(round(top[i] + (bottom[i] - top[i]) * ratio) for i in range(3))
        draw.line([(0, y), (width, y)], fill=color)
    return image


def glow(canvas, box, color, blur):
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    ImageDraw.Draw(layer).ellipse(box, fill=color)
    return Image.alpha_composite(canvas, layer.filter(ImageFilter.GaussianBlur(blur)))


def icon(size=1024):
    """Transparent mark only: no tile, no background."""
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    mark_width = int(size * 0.9)
    mark_height = mark_width * 54 / 62
    mask = mark_mask(
        size,
        ((size - mark_width) / 2, (size - mark_height) / 2, mark_width, mark_height),
    )
    gradient = vertical_gradient((size, size), BLUE_LIGHT, BLUE).convert("RGBA")
    gradient.putalpha(mask)
    canvas = Image.alpha_composite(canvas, gradient)
    return canvas


def banner(size=(1600, 500)):
    width, height = size
    canvas = vertical_gradient(size, NAVY_TOP, NAVY_BOTTOM).convert("RGBA")
    canvas = glow(canvas, [-width * 0.1, -height * 0.4, width * 0.55, height * 0.9], BLUE + (55,), 130)
    canvas = glow(canvas, [width * 0.55, height * 0.1, width * 1.1, height * 1.2], CYAN + (28,), 150)

    draw = ImageDraw.Draw(canvas)
    scale = height / 500

    icon_size = int(260 * scale)
    logo = icon(1024).resize((icon_size, icon_size), Image.LANCZOS)

    text_x = int(88 * scale) + icon_size + int(52 * scale)
    title_font = font(SEGOE_BOLD, int(74 * scale))
    product_font = font(SEGOE_SEMIBOLD, int(40 * scale))
    subtitle_font = font(SEGOE, int(30 * scale))
    models_font = font(SEGOE_SEMIBOLD, int(26 * scale))
    meta_font = font(SEGOE, int(24 * scale))

    title_baseline = int(204 * scale)
    subtitle_baseline = int(262 * scale)
    meta_baseline = int(322 * scale)

    # Center the mark against the text block instead of the canvas.
    title_top = title_baseline + draw.textbbox((0, 0), "AllTokens", font=title_font, anchor="ls")[1]
    meta_bottom = meta_baseline + draw.textbbox((0, 0), "Unofficial VS Code Extension", font=meta_font, anchor="ls")[3]
    icon_y = int((title_top + meta_bottom) / 2 - icon_size / 2)
    canvas.alpha_composite(logo, (int(88 * scale), icon_y))

    title = "AllTokens"
    draw.text((text_x, title_baseline), title, font=title_font, fill=TEXT, anchor="ls")
    title_width = draw.textlength(title, font=title_font)
    draw.text(
        (text_x + title_width + int(18 * scale), title_baseline),
        "Copilot Provider",
        font=product_font,
        fill=(124, 196, 255),
        anchor="ls",
    )

    draw.text(
        (text_x, subtitle_baseline),
        "OpenAI-compatible models in Copilot Chat",
        font=subtitle_font,
        fill=MUTED,
        anchor="ls",
    )

    models_text = "470+ models"
    draw.text((text_x, meta_baseline), models_text, font=models_font, fill=(124, 196, 255), anchor="ls")
    models_width = draw.textlength(models_text, font=models_font)
    dot_x = text_x + models_width + int(14 * scale)
    dot_radius = max(2, int(2.5 * scale))
    dot_center_y = meta_baseline - int(9 * scale)
    draw.ellipse(
        [dot_x, dot_center_y - dot_radius, dot_x + dot_radius * 2, dot_center_y + dot_radius],
        fill=(100, 116, 139),
    )
    draw.text(
        (dot_x + dot_radius * 2 + int(14 * scale), meta_baseline),
        "Unofficial VS Code Extension",
        font=meta_font,
        fill=MUTED,
        anchor="ls",
    )

    draw.text(
        (width - int(88 * scale), height - int(54 * scale)),
        "github.com/ToshiNamura/alltokens-copilot-provider",
        font=font(SEGOE, int(18 * scale)),
        fill=(71, 85, 105),
        anchor="rs",
    )
    return canvas


def main():
    resources = ROOT / "resources"
    docs = ROOT / "docs"
    resources.mkdir(parents=True, exist_ok=True)
    docs.mkdir(parents=True, exist_ok=True)

    master = icon(1024)
    master.resize((256, 256), Image.LANCZOS).save(resources / "icon.png")
    master.resize((128, 128), Image.LANCZOS).save(resources / "icon-128.png")

    banner().convert("RGB").save(docs / "banner.png")
    print("wrote resources/icon.png, resources/icon-128.png, docs/banner.png")


if __name__ == "__main__":
    main()
