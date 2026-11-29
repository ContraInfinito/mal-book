"""Turn the raw character images in assets/source into clean, colour-matched cut-outs.

Run from the project root:  python tools/prepare_chars.py

For each image it:
  1. removes a baked-in background (white or a fake grey checkerboard) by flood-filling
     from the image border, so light areas *inside* the outlines (wings, stars) survive;
  2. feathers the edge by a pixel so cut-outs don't look jagged on coloured paper;
  3. pulls every image's outline colour and body yellow toward one shared palette, so
     art from different sources reads as one set;
  4. trims empty space and writes assets/chars/<name>.png.
"""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets" / "source"
OUT = ROOT / "assets" / "chars"

# Shared palette (matches the CSS tokens in the site).
OUTLINE = np.array([92, 58, 46], dtype=np.float32)    # warm cocoa brown
CUSTARD = np.array([255, 241, 168], dtype=np.float32)  # body yellow

# source file -> output name. ppp4 is left out: black outlines, different style.
IMAGES = {
    "ppp5.png": "cupid",
    "ppp9.png": "hearts-wings",
    "ppp7.png": "laughing",
    "ppp3.webp": "tophat",
    "ppp2.png": "friends",
    "ppp8.jpg": "pillow",
    "ppp1.jpg": "waving",
    "ppp6.png": "peeking",
}


def remove_background(rgba: np.ndarray) -> np.ndarray:
    rgb = rgba[..., :3].astype(np.float32)
    alpha = rgba[..., 3].astype(np.float32)
    if (alpha < 20).mean() > 0.05:  # already genuinely transparent
        return rgba

    bright = rgb.mean(axis=2)
    spread = rgb.max(axis=2) - rgb.min(axis=2)
    # light and nearly colourless = white page or checkerboard squares
    light_neutral = (bright > 200) & (spread < 22)

    labels, _ = ndimage.label(light_neutral)
    border = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
    border = border[border != 0]
    background = np.isin(labels, border)

    # Grow by one pixel to swallow the anti-aliased fringe, then soften.
    background = ndimage.binary_dilation(background, iterations=1)
    new_alpha = (~background).astype(np.float32) * 255
    new_alpha = ndimage.gaussian_filter(new_alpha, sigma=0.7)
    out = rgba.copy()
    out[..., 3] = np.minimum(alpha, new_alpha).astype(np.uint8)
    return out


def harmonise(rgba: np.ndarray) -> np.ndarray:
    rgb = rgba[..., :3].astype(np.float32)
    lum = rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)

    # Outlines: dark pixels slide toward the shared brown, keeping their shading.
    dark_w = np.clip((130 - lum) / 70, 0, 1)[..., None] * 0.85
    rgb = rgb * (1 - dark_w) + OUTLINE * dark_w

    # Body: pale warm-yellow pixels slide toward the shared custard yellow.
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    is_yellow = (r > 215) & (g > 200) & (b < 205) & (r - b > 45) & (np.abs(r - g) < 40)
    yellow_w = ndimage.gaussian_filter(is_yellow.astype(np.float32), 1.0)[..., None] * 0.7
    rgb = rgb * (1 - yellow_w) + CUSTARD * yellow_w

    out = rgba.copy()
    out[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    return out


def trim(img: Image.Image, pad: int = 6) -> Image.Image:
    box = img.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
    if not box:
        return img
    l, t, r, b = box
    return img.crop((max(l - pad, 0), max(t - pad, 0), min(r + pad, img.width), min(b + pad, img.height)))


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for src, name in IMAGES.items():
        arr = np.array(Image.open(SRC / src).convert("RGBA"))
        arr = harmonise(remove_background(arr))
        img = trim(Image.fromarray(arr, "RGBA"))
        img.save(OUT / f"{name}.png", optimize=True)
        print(f"{src:10} -> chars/{name}.png  {img.width}x{img.height}")


if __name__ == "__main__":
    main()
