"""Generates AllTokens Copilot Provider branding: badge icon, repository banner
and a GitHub social preview card.

Visual language follows the Microsoft C/C++ extension badge: dark ring, coloured
caps, white band with bold dark lettering.

Usage: python tools/make-branding.py
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
PURPLE = (168, 85, 200)
DARK = (43, 43, 43)
WHITE = (255, 255, 255)
BAND_TEXT = "AllTokens"


def font(path, size):
    return ImageFont.truetype(path, size)


ARIAL_BOLD = "C:/Windows/Fonts/arialbd.ttf"
ARIAL = "C:/Windows/Fonts/arial.ttf"
CONSOLA = "C:/Windows/Fonts/consola.ttf"


def vertical_gradient(size, top, bottom):
    width, height = size
    image = Image.new("RGB", size, top)
    draw = ImageDraw.Draw(image)
    for y in range(height):
        ratio = y / max(1, height - 1)
        color = tuple(round(top[i] + (bottom[i] - top[i]) * ratio) for i in range(3))
        draw.line([(0, y), (width, y)], fill=color)
    return image


def badge(size):
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    inset = int(size * 0.02)
    box = [inset, inset, size - inset, size - inset]
    draw.ellipse(box, fill=PURPLE)

    circle_mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(circle_mask).ellipse(box, fill=255)
    band_mask = Image.new("L", (size, size), 0)
    half = int(size * 0.335 / 2)
    center = size // 2
    ImageDraw.Draw(band_mask).rectangle([0, center - half, size, center + half], fill=255)
    band_mask = Image.composite(band_mask, Image.new("L", (size, size), 0), circle_mask)
    canvas.paste(Image.new("RGBA", (size, size), WHITE + (255,)), (0, 0), band_mask)

    draw.ellipse(box, outline=DARK, width=max(3, int(size * 0.055)))

    text_font = font(ARIAL_BOLD, int(size * 0.135))
    left, top, right, bottom = draw.textbbox((0, 0), BAND_TEXT, font=text_font)
    draw.text(
        ((size - (right - left)) / 2 - left, (size - (bottom - top)) / 2 - top - int(size * 0.004)),
        BAND_TEXT,
        font=text_font,
        fill=DARK,
    )
    return canvas


def glow(canvas, box, color, blur):
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    ImageDraw.Draw(layer).ellipse(box, fill=color)
    return Image.alpha_composite(canvas, layer.filter(ImageFilter.GaussianBlur(blur)))


def rounded_pill(draw, xy, text, text_font, fill, text_fill, padding=22):
    left, top, right, bottom = draw.textbbox((0, 0), text, font=text_font)
    width = (right - left) + padding * 2
    height = (bottom - top) + padding
    draw.rounded_rectangle([xy[0], xy[1], xy[0] + width, xy[1] + height], radius=height // 2, fill=fill)
    draw.text((xy[0] + padding - left, xy[1] + (height - (bottom - top)) / 2 - top), text, font=text_font, fill=text_fill)
    return width


def banner(size=(1600, 500)):
    width, height = size
    canvas = vertical_gradient(size, (9, 14, 28), (30, 27, 75)).convert("RGBA")
    canvas = glow(canvas, [width * 0.05, height * 0.1, width * 0.55, height * 0.9], (56, 189, 248, 60), 90)
    canvas = glow(canvas, [width * 0.55, -height * 0.3, width * 1.05, height * 0.7], (168, 85, 200, 70), 120)

    draw = ImageDraw.Draw(canvas)
    scale = height / 500

    icon_size = int(300 * scale)
    icon = badge(1024).resize((icon_size, icon_size), Image.LANCZOS)
    icon_x, icon_y = int(80 * scale), (height - icon_size) // 2
    canvas.alpha_composite(icon, (icon_x, icon_y))

    text_x = icon_x + icon_size + int(56 * scale)
    title_font = font(ARIAL_BOLD, int(64 * scale))
    subtitle_font = font(ARIAL, int(30 * scale))
    pill_font = font(ARIAL_BOLD, int(20 * scale))
    mono_font = font(CONSOLA, int(20 * scale))

    draw.text((text_x, int(120 * scale)), "AllTokens", font=title_font, fill=(255, 255, 255))
    title_box = draw.textbbox((text_x, int(120 * scale)), "AllTokens", font=title_font)
    draw.text((title_box[2] + int(16 * scale), title_box[1] + int(10 * scale)), "Copilot Provider", font=font(ARIAL_BOLD, int(40 * scale)), fill=(196, 181, 253))

    draw.text(
        (text_x, int(215 * scale)),
        "OpenAI-compatible models in Copilot Chat",
        font=subtitle_font,
        fill=(203, 213, 225),
    )

    pills = ["Add models from the catalog", "Streaming", "Tool calling", "Agent mode"]
    x = text_x
    y = int(285 * scale)
    for index, label in enumerate(pills):
        fill = (56, 189, 248, 46) if index % 2 == 0 else (168, 85, 200, 52)
        pill_width = rounded_pill(draw, (x, y), label, pill_font, fill, (226, 232, 240))
        x += pill_width + int(14 * scale)

    draw.text(
        (text_x, int(355 * scale)),
        "meta/muse-ember-1.1:free   ·   qwen/qwen4-max   ·   and 470+ more",
        font=mono_font,
        fill=(148, 163, 184),
    )

    draw.text(
        (width - int(80 * scale), height - int(56 * scale)),
        "github.com/ToshiNamura/alltokens-copilot-provider",
        font=font(ARIAL, int(18 * scale)),
        fill=(100, 116, 139),
        anchor="rs",
    )
    return canvas


def main():
    resources = ROOT / "resources"
    docs = ROOT / "docs"
    resources.mkdir(parents=True, exist_ok=True)
    docs.mkdir(parents=True, exist_ok=True)

    master = badge(1024)
    master.resize((256, 256), Image.LANCZOS).save(resources / "icon.png")
    master.resize((128, 128), Image.LANCZOS).save(resources / "icon-128.png")

    b = banner().convert("RGB")
    b.save(docs / "banner.png")

    print("wrote resources/icon.png, resources/icon-128.png, docs/banner.png")


if __name__ == "__main__":
    main()
