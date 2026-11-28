"""Extract the logo (transparent) and fabric swatches from the original photos."""
import sys
from PIL import Image, ImageOps, ImageFilter
import numpy as np

LOGO_SRC, FABRIC_SRC = sys.argv[1], sys.argv[2]

# --- Logo: dark ink on cream paper -> transparent PNG (white + black versions)
src = Image.open(LOGO_SRC).convert("L")
box = (250, 740, 700, 1300)
crop = np.asarray(src.crop(box), dtype=np.float32)
paper = np.percentile(crop, 90)
ink = np.percentile(crop, 1)
alpha = np.clip((paper - crop) / (paper - ink), 0, 1)
alpha[alpha < 0.12] = 0                      # kill paper texture
alpha = (alpha ** 0.8 * 255).astype(np.uint8)
a = Image.fromarray(alpha)
bbox = a.getbbox()
a = a.crop(bbox)
pad = 20
a = ImageOps.expand(a, pad, fill=0)
a = a.resize((a.width * 3, a.height * 3), Image.LANCZOS).filter(ImageFilter.SMOOTH)
for name, rgb in (("logo-white.png", (255, 255, 255)), ("logo-black.png", (20, 18, 16)),
                  ("logo-cream.png", (245, 238, 226))):
    img = Image.new("RGBA", a.size, rgb + (0,))
    img.putalpha(a)
    img.save(f"assets/{name}")

# --- Fabric swatches (coords in the 943x2048 photo)
fab = Image.open(FABRIC_SRC).convert("RGB")
swatches = {
    "01-blue-plaid": (40, 215, 560, 640),
    "02-navy-solid": (670, 260, 920, 640),
    "03-blush-pink-satin": (15, 770, 215, 1170),
    "04-cream-black-polka-dot": (330, 770, 700, 1080),
    "05-lime-green": (770, 990, 940, 1270),
    "06-burgundy": (30, 1280, 430, 1760),
    "07-navy-red-polka-dot": (575, 1330, 905, 1780),
}
thumbs = []
for name, b in swatches.items():
    s = fab.crop(b)
    s.save(f"assets/fabrics/{name}.jpg", quality=95)
    thumbs.append(ImageOps.fit(s, (300, 300)))
sheet = Image.new("RGB", (300 * 4 + 50, 300 * 2 + 30), "white")
for i, t in enumerate(thumbs):
    sheet.paste(t, (10 + (i % 4) * 310, 10 + (i // 4) * 310))
sheet.save("assets/fabrics/00-all-fabrics-sheet.jpg", quality=92)
print("logo size", a.size)
