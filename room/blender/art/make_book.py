"""The Book of Mormon's cover and spine for the right nightstand (furnish.py nightstands): run once with Python + Pillow.
Left 600 px: the cover; right 60 px: the spine, read top to bottom."""
import os
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__))
NAVY, GOLD = (27, 33, 58), (214, 182, 104)
F = lambda size: ImageFont.truetype("C:/Windows/Fonts/pala.ttf", size)
im = Image.new("RGB", (660, 900), NAVY); d = ImageDraw.Draw(im)
def centred(text, y, font, x0=0, w=600, spacing=0):
    tw = d.textlength(text, font=font) + spacing * (len(text) - 1); x = x0 + (w - tw) / 2
    for ch in text:
        d.text((x, y), ch, font=font, fill=GOLD); x += d.textlength(ch, font=font) + spacing
d.line((150, 150, 450, 150), fill=GOLD, width=3)
for k, word in enumerate(("THE", "BOOK", "OF", "MORMON")): centred(word, 172 + k * 92, F(84), spacing=2)
d.line((150, 548, 450, 548), fill=GOLD, width=3)
centred("ANOTHER TESTAMENT OF", 590, F(30), spacing=2); centred("JESUS CHRIST", 630, F(30), spacing=2)
d.line((600, 0, 600, 900), fill=(18, 22, 40), width=3)                       # the hinge between cover and spine
spine = Image.new("RGB", (900, 60), NAVY); s = ImageDraw.Draw(spine)
text = "THE BOOK OF MORMON   ·   ANOTHER TESTAMENT OF JESUS CHRIST"; f = F(26)
s.text(((900 - s.textlength(text, font=f)) / 2, 14), text, font=f, fill=GOLD)
im.paste(spine.rotate(-90, expand=True), (600, 0))
im.save(os.path.join(HERE, "book-of-mormon.png")); print("book-of-mormon.png")
