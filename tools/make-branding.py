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
CONSOLA = "C:/Windows/Fonts/consola.ttf"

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
    canvas = vertical_gradient((size, size), NAVY_TOP, NAVY_BOTTOM).convert("RGBA")
    canvas = glow(
        canvas,
        [size * 0.12, size * 0.18, size * 0.88, size * 0.82],
        BLUE + (70,),
        size * 0.12,
    )

    rounded = Image.new("L", (size, size), 0)
    ImageDraw.Draw(rounded).rounded_rectangle(
        [0, 0, size - 1, size - 1], radius=int(size * 0.22), fill=255
    )
    canvas.putalpha(rounded)

    mark_size = int(size * 0.66)
    mark = mark_mask(size, ((size - mark_size) / 2, (size - mark_size * 54 / 62) / 2, mark_size, mark_size * 54 / 62))

    # Blue gradient mark: lighter at the top, brand blue at the bottom.
    gradient = vertical_gradient((size, size), BLUE_LIGHT, BLUE).convert("RGBA")
    gradient.putalpha(mark)
    canvas = Image.alpha_composite(canvas, gradient)
    return canvas


def rounded_pill(draw, xy, text, text_font, fill, text_fill, padding=(22, 12)):
    left, top, right, bottom = draw.textbbox((0, 0), text, font=text_font)
    width = (right - left) + padding[0] * 2
    height = (bottom - top) + padding[1] * 2
    draw.rounded_rectangle(
        [xy[0], xy[1], xy[0] + width, xy[1] + height], radius=height // 2, fill=fill
    )
    draw.text(
        (xy[0] + padding[0] - left, xy[1] + padding[1] - top),
        text,
        font=text_font,
        fill=text_fill,
    )
    return width


def banner(size=(1600, 500)):
    width, height = size
    canvas = vertical_gradient(size, NAVY_TOP, NAVY_BOTTOM).convert("RGBA")
    canvas = glow(canvas, [-width * 0.1, -height * 0.4, width * 0.55, height * 0.9], BLUE + (55,), 130)
    canvas = glow(canvas, [width * 0.55, height * 0.1, width * 1.1, height * 1.2], CYAN + (28,), 150)

    draw = ImageDraw.Draw(canvas)
    scale = height / 500

    icon_size = int(260 * scale)
    logo = icon(1024).resize((icon_size, icon_size), Image.LANCZOS)
    icon_x, icon_y = int(88 * scale), (height - icon_size) // 2
    canvas.alpha_composite(logo, (icon_x, icon_y))

    text_x = icon_x + icon_size + int(52 * scale)
    title_font = font(SEGOE_BOLD, int(74 * scale))
    product_font = font(SEGOE_SEMIBOLD, int(40 * scale))
    subtitle_font = font(SEGOE, int(30 * scale))
    pill_font = font(SEGOE_SEMIBOLD, int(20 * scale))
    mono_font = font(CONSOLA, int(20 * scale))

    title = "AllTokens"
    draw.text((text_x, int(118 * scale)), title, font=title_font, fill=TEXT)
    title_box = draw.textbbox((text_x, int(118 * scale)), title, font=title_font)
    draw.text(
        (title_box[2] + int(18 * scale), title_box[1] + int(16 * scale)),
        "Copilot Provider",
        font=product_font,
        fill=(124, 196, 255),
    )

    draw.text(
        (text_x, int(220 * scale)),
        "OpenAI-compatible models in Copilot Chat",
        font=subtitle_font,
        fill=MUTED,
    )

    pills = [
        ("Add models from the catalog", BLUE + (46,), (147, 197, 253)),
        ("Streaming", CYAN + (34,), (165, 243, 252)),
        ("Tool calling", BLUE + (46,), (147, 197, 253)),
        ("Agent mode", CYAN + (34,), (165, 243, 252)),
    ]
    pills_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    pills_draw = ImageDraw.Draw(pills_layer)
    x = text_x
    y = int(292 * scale)
    for label, fill, text_fill in pills:
        pill_width = rounded_pill(pills_draw, (x, y), label, pill_font, fill, text_fill)
        x += pill_width + int(14 * scale)
    canvas = Image.alpha_composite(canvas, pills_layer)
    draw = ImageDraw.Draw(canvas)

    draw.text(
        (text_x, int(362 * scale)),
        "meta/muse-ember-1.1:free   ·   qwen/qwen4-max   ·   and 470+ more",
        font=mono_font,
        fill=(100, 116, 139),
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
