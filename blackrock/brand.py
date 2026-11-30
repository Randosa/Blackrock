"""Regenerate Blackrock's original launcher and homepage mark with Pillow."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path("patches/fenix-overlay/app/src/release")
SURFACE = "#202321"
PAPER = "#F4F2E9"
INK = "#242924"
# A chipped obsidian silhouette with a lit top ridge and dark front facets.
OUTLINE = ((28, 57), (39, 37), (57, 29), (75, 39), (82, 58), (65, 77), (43, 75))
FACETS = (
    ("#F0EEE6", ((39, 37), (57, 29), (65, 45), (51, 51))),
    ("#BBBDB7", ((57, 29), (75, 39), (65, 45))),
    ("#808683", ((28, 57), (39, 37), (51, 51), (43, 75))),
    ("#545B5A", ((43, 75), (51, 51), (65, 77))),
    ("#A1A7A2", ((51, 51), (65, 45), (82, 58), (65, 77))),
    ("#6C7471", ((65, 45), (75, 39), (82, 58))),
)


def draw_mark(image, color, origin=(0, 0), size=None):
    x, y = origin
    scale = (size or image.width) / 108
    draw = ImageDraw.Draw(image)
    def polygon(points, fill):
        draw.polygon([(x + px*scale, y + py*scale) for px, py in points], fill=fill)

    polygon(OUTLINE, color)
    if color == PAPER:
        for fill, points in FACETS:
            polygon(points, fill)


def path_data(points):
    return "M" + "L".join(f"{x},{y}" for x, y in points) + "Z"


def launcher(path, private=False):
    with Image.open(path) as original:
        size = original.width
    image = Image.new("RGBA", (size*4, size*4))
    draw = ImageDraw.Draw(image)
    bounds = (0, 0, image.width - 1, image.height - 1)
    if "round" in path.stem:
        draw.ellipse(bounds, fill=INK if private else SURFACE)
    else:
        draw.rounded_rectangle(bounds, radius=image.width/5, fill=INK if private else SURFACE)
    draw_mark(image, PAPER)
    image.resize((size, size), Image.Resampling.LANCZOS).save(path, lossless=True)


for path in sorted((*ROOT.glob("*.webp"), *ROOT.glob("res/mipmap-*/*.webp"))):
    launcher(path, "private" in path.name)

for name in ("ic_launcher_foreground", "ic_launcher_private_foreground",
             "ic_launcher_monochrome", "animated_splash_screen"):
    monochrome = name.endswith("monochrome")
    if monochrome:
        outline = path_data(OUTLINE)
        cut = path_data(((39, 38), (51, 50), (75, 40), (52, 53), (44, 73), (49, 52)))
        paths = f'    <path android:fillColor="#FFFFFF" android:fillType="evenOdd" android:pathData="{outline} {cut}"/>'
    else:
        paths = "\n".join(
            f'    <path android:fillColor="{fill}" android:pathData="{path_data(points)}"/>'
            for fill, points in FACETS
        )
    (ROOT / "res/drawable" / f"{name}.xml").write_text(f"""<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp"
    android:viewportWidth="108" android:viewportHeight="108">
{paths}
</vector>
""")

for path in sorted(ROOT.glob("res/drawable*/ic_*wordmark*.webp")):
    with Image.open(path) as original:
        width, height = original.size
    image = Image.new("RGBA", (width*4, height*4))
    color = PAPER if "private" in path.name else INK
    if path.stem == "ic_wordmark_logo":
        ImageDraw.Draw(image).rounded_rectangle(
            (0, 0, image.width - 1, image.height - 1), radius=image.height/5, fill=SURFACE,
        )
        draw_mark(image, PAPER, size=image.height)
    else:
        draw = ImageDraw.Draw(image)
        font = ImageFont.load_default(size=int(image.height*.64))
        x = image.height*.85 if "logo" in path.name else 0
        if x:
            draw_mark(image, color, size=image.height)
        draw.text((x, image.height/2), "Blackrock", font=font, fill=color, anchor="lm")
    image.resize((width, height), Image.Resampling.LANCZOS).save(path, lossless=True)

for folder in Path("patches/gecko-overlay/ironfox/branding").glob("*/content"):
    for path in sorted(folder.glob("*.png")):
        with Image.open(path) as original:
            width, height = original.size
        image = Image.new("RGBA", (width*4, height*4))
        side = min(image.size)
        x, y = (image.width-side)/2, (image.height-side)/2
        ImageDraw.Draw(image).rounded_rectangle(
            (x, y, x + side - 1, y + side - 1), radius=side/5, fill=SURFACE,
        )
        draw_mark(image, PAPER, origin=(x, y), size=side)
        image.resize((width, height), Image.Resampling.LANCZOS).save(path)
    paths = "\n".join(f'  <path fill="{fill}" d="{path_data(points)}"/>' for fill, points in FACETS)
    (folder / "about-logo.svg").write_text(f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108">
  <rect width="108" height="108" rx="22" fill="{SURFACE}"/>
{paths}
</svg>
""")
