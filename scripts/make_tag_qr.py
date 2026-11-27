"""Generate print-ready QR codes for the luggage tag page.

Usage: python3 scripts/make_tag_qr.py [URL]
Writes tag/print/luggage-tag-qr.pdf (vector, several sizes), .svg and .png.
Requires: pip install segno reportlab
"""
import pathlib
import sys

import segno
from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.pdfgen import canvas

URL = sys.argv[1] if len(sys.argv) > 1 else "https://home.esemay.com/tag/"
OUT = pathlib.Path(__file__).resolve().parent.parent / "tag" / "print"
OUT.mkdir(parents=True, exist_ok=True)

# High error correction survives scuffs and wear on a bag.
qr = segno.make(URL, error="h", micro=False)
qr.save(OUT / "luggage-tag-qr.svg", scale=10, border=4)
qr.save(OUT / "luggage-tag-qr.png", scale=40, border=4)  # ~1600px, fine for any printer

matrix = [list(row) for row in qr.matrix]
n = len(matrix)


def draw_qr(c, x, y, size):
    """Draw the QR as vector squares with x,y = bottom-left, including a 4-module quiet zone."""
    total = n + 8
    m = size / total
    c.setFillColorRGB(1, 1, 1)
    c.rect(x, y, size, size, stroke=0, fill=1)
    c.setFillColorRGB(0, 0, 0)
    for r, row in enumerate(matrix):
        for col, v in enumerate(row):
            if v:
                c.rect(x + (col + 4) * m, y + size - (r + 5) * m, m * 1.002, m * 1.002, stroke=0, fill=1)


c = canvas.Canvas(str(OUT / "luggage-tag-qr.pdf"), pagesize=letter)
c.setTitle("Luggage Tag QR")
W, H = letter
c.setFont("Helvetica-Bold", 16)
c.drawString(0.75 * inch, H - 0.9 * inch, "Luggage tag QR code")
c.setFont("Helvetica", 10)
c.drawString(0.75 * inch, H - 1.15 * inch, f"Links to {URL}   Print at 100% scale (no 'fit to page'). Test-scan before laminating.")

y_top = H - 1.6 * inch
x = 0.75 * inch
for size_in in (0.75, 1.0, 1.5, 2.0):
    s = size_in * inch
    label_h = 0.28 * inch
    draw_qr(c, x, y_top - s, s)
    c.setFont("Helvetica-Bold", max(6, size_in * 9))
    c.drawCentredString(x + s / 2, y_top - s - label_h * 0.8, "SCAN IF FOUND")
    c.setFont("Helvetica", 8)
    c.drawCentredString(x + s / 2, y_top - s - label_h * 1.6, f'{size_in}" square')
    # light cut guide
    c.setStrokeColorRGB(0.75, 0.75, 0.75)
    c.setDash(2, 2)
    c.rect(x - 4, y_top - s - label_h * 1.9 - 4, s + 8, s + label_h * 1.9 + 8, stroke=1, fill=0)
    c.setDash()
    x += s + 0.45 * inch

c.save()
print(f"QR v{qr.version} ({n}x{n} modules) for {URL}\nWrote {OUT}")
