"""Generate print-ready QR codes for luggage tags.

Usage:
  python3 scripts/make_tag_qr.py OUT_DIR id1:"Label one" id2:"Label two"

Tag IDs come from the "Tags" tab of the private Google Sheet. The output
contains the secret tag URLs, so OUT_DIR must NOT be inside this public repo
(tag/print/ is gitignored as a safety net). Writes luggage-tags.pdf plus an
SVG and PNG per tag. Requires: pip install segno reportlab
"""
import pathlib
import secrets
import sys

import segno
from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.pdfgen import canvas

BASE_URL = "https://home.esemay.com/tag/"


def new_id():
    """8 random lowercase letters/digits (no look-alikes): ~1e12 possibilities."""
    alphabet = "abcdefghjkmnpqrstuvwxyz23456789"
    return "".join(secrets.choice(alphabet) for _ in range(8))


if len(sys.argv) >= 2 and sys.argv[1] == "--new-id":
    print(new_id())
    sys.exit()
if len(sys.argv) < 3:
    sys.exit(__doc__)

OUT = pathlib.Path(sys.argv[1]).resolve()
OUT.mkdir(parents=True, exist_ok=True)
tags = [tuple(a.split(":", 1)) if ":" in a else (a, a) for a in sys.argv[2:]]


def url_for(tag_id):
    return f"{BASE_URL}?t={tag_id}"


def draw_qr(c, matrix, x, y, size):
    """Vector QR with x,y = bottom-left, including a 4-module quiet zone."""
    n = len(matrix)
    m = size / (n + 8)
    c.setFillColorRGB(1, 1, 1)
    c.rect(x, y, size, size, stroke=0, fill=1)
    c.setFillColorRGB(0, 0, 0)
    for r, row in enumerate(matrix):
        for col, v in enumerate(row):
            if v:
                c.rect(x + (col + 4) * m, y + size - (r + 5) * m, m * 1.002, m * 1.002, stroke=0, fill=1)


SIZES = (0.75, 1.0, 1.5, 2.0)
ROW_H = 2.0 * inch + 0.95 * inch
W, H = letter

c = canvas.Canvas(str(OUT / "luggage-tags.pdf"), pagesize=letter)
c.setTitle("Luggage Tag QR Codes")


def page_header():
    c.setFont("Helvetica-Bold", 16)
    c.drawString(0.75 * inch, H - 0.9 * inch, "Luggage tag QR codes")
    c.setFont("Helvetica", 10)
    c.drawString(0.75 * inch, H - 1.15 * inch,
                 "Print at 100% scale (no 'fit to page'). 1\" or larger recommended. Test-scan before laminating.")
    return H - 1.55 * inch


y_top = page_header()
for tag_id, name in tags:
    url = url_for(tag_id)
    qr = segno.make(url, error="h", micro=False)
    qr.save(OUT / f"qr-{tag_id}.svg", scale=10, border=4)
    qr.save(OUT / f"qr-{tag_id}.png", scale=40, border=4)
    matrix = [list(row) for row in qr.matrix]

    if y_top - ROW_H < 0.5 * inch:
        c.showPage()
        y_top = page_header()

    c.setFont("Helvetica-Bold", 11)
    c.drawString(0.75 * inch, y_top, f"{name or tag_id}  ")
    c.setFont("Helvetica", 9)
    c.drawString(0.75 * inch + c.stringWidth(f"{name or tag_id}  ", "Helvetica-Bold", 11), y_top, url)
    top = y_top - 0.2 * inch

    x = 0.75 * inch
    for size_in in SIZES:
        s = size_in * inch
        lh = 0.28 * inch
        draw_qr(c, matrix, x, top - s, s)
        c.setFont("Helvetica-Bold", max(6, size_in * 9))
        c.drawCentredString(x + s / 2, top - s - lh * 0.8, "SCAN IF FOUND")
        c.setFont("Helvetica", 8)
        c.drawCentredString(x + s / 2, top - s - lh * 1.6, f'{size_in}"')
        c.setStrokeColorRGB(0.75, 0.75, 0.75)
        c.setDash(2, 2)
        c.rect(x - 4, top - s - lh * 1.9 - 4, s + 8, s + lh * 1.9 + 8, stroke=1, fill=0)
        c.setDash()
        x += s + 0.45 * inch
    print(f"{tag_id:<12} QR v{qr.version}  {url}")
    y_top -= ROW_H

c.save()
print(f"Wrote {OUT / 'luggage-tags.pdf'}")
