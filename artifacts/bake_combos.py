#!/usr/bin/env python3
"""Bakes the IntelliJ and PyCharm combo poses into extra rows of their sprite sheets.

Their combo designs (intellij-combo.html, pycharm-combo.html) animate the sprites in code, so the
frames are produced here with the same numbers. Rows 0-7 of a sheet are the character design's own;
everything below is rewritten, so the script can be run again. The left art is the mirrored right art
apart from the logo, so it is made by mirroring, transforming and mirroring back.

Needs Pillow. Run from anywhere: python3 artifacts/bake_combos.py
"""
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

ASSETS = Path(__file__).resolve().parent.parent / "frontend/public/assets/characters"
CW, CH, COLUMNS, BASE_ROWS = 192, 128, 6, 8


def kf(t, keys):
    """The designs' keyframe helper: eased out when rising, smooth when falling."""
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t <= t1:
            k = (t - t0) / (t1 - t0)
            e = 1 - (1 - k) ** 3 if v1 > v0 else k * k * (3 - 2 * k)
            return v0 + (v1 - v0) * e
    return keys[-1][1]


def blank():
    return Image.new("RGBA", (CW, CH))


def only(image, box):
    out = blank()
    out.paste(image.crop(box), box[:2])
    return out


def without(image, box):
    out = image.copy()
    out.paste((0, 0, 0, 0), box)
    return out


def rotate(image, radians, pivot, shift=(0, 0)):
    """Like canvas rotate(): positive is clockwise."""
    return image.rotate(-math.degrees(radians), resample=Image.NEAREST, center=pivot, translate=shift)


def shear(image, offset):
    """Moves every row y by offset(y) = (dx, dy)."""
    out = blank()
    for y in range(CH):
        dx, dy = offset(y)
        row = image.crop((0, y, CW, y + 1))
        out.alpha_composite(row, (max(dx, 0), y + dy), (max(-dx, 0), 0))
    return out


# ---- IntelliJ: kick, then winding up and throwing a test tube ----

HIP = (106, 106)
LEG = (97, 106, 127, 126)


def lean_by(image, lean):
    def offset(y):
        k = 1 if y <= 72 else (100 - y) / 28 if y < 100 else 0
        return round(lean * k), 0

    return shear(image, offset)


def empty_hand(cell, row, pulled_back=0, raised=0):
    """[pulled_back] and [raised] say how the fist moved from where it is fully stretched."""
    out = cell.copy()
    draw = ImageDraw.Draw(out)
    if row == 0:  # the tube above the fist
        out.paste((0, 0, 0, 0), (119, 54, 125, 59))
        draw.point((120, 59), fill=(0, 0, 0, 255))
    else:  # the tube sticking out of the fist
        x = 153 - pulled_back
        y = 67 - raised
        out.paste((0, 0, 0, 0), (x, y, x + 6, y + 6))
        draw.line((x - 1, y, x - 1, y + 5), fill=(0, 0, 0, 255))
    return out


def tube(frame, x, y, angle):
    size = 17
    glass = Image.new("RGBA", (size, size))
    draw = ImageDraw.Draw(glass)
    c = size // 2
    for rx, ry, w, h, color in [
        (-3, -6, 6, 13, "#000000"), (-2, -4, 4, 10, "#e6fbff"), (-2, 1, 4, 5, "#ff4fa8"),
        (-2, 1, 1, 3, "#ffb3dc"), (-2, -5, 4, 2, "#8a8f99"),
    ]:
        draw.rectangle((c + rx, c + ry, c + rx + w - 1, c + ry + h - 1), fill=color)
    frame.alpha_composite(rotate(glass, angle, (c, c)), (round(x) - c, round(y) - c))


def intellij(cell):
    idle = cell(0, 0)
    body, leg = without(idle, LEG), only(idle, LEG)

    def kick(t):
        angle = kf(t, [(0, 0), (110, -0.7), (165, -1.38), (245, -1.38), (420, 0)])
        lean = kf(t, [(0, 0), (110, -2), (165, -5), (245, -5), (420, 0)])
        out = lean_by(body, lean)
        out.alpha_composite(rotate(leg, angle, HIP, (round(-angle * 3), 0)))
        return out

    wind_up = [lean_by(cell(2, 0), kf(t, [(0, 0), (190, -5)])) for t in (60, 190)]
    release = [lean_by(empty_hand(cell(2, 2), 2), kf(t, [(0, -5), (40, 3), (260, 0)])) for t in (40, 150)]
    recover = empty_hand(cell(2, 4), 2, pulled_back=15, raised=1)
    # A fresh tube comes up from the belt into the hand.
    reload = empty_hand(cell(0, 0), 0)
    k = 0.6
    tube(reload, 108 + (121.5 - 108) * k, 86 + (57 - 86) * k - math.sin(k * math.pi) * 8, (1 - k) * -0.6)
    return {
        8: [kick(t) for t in (55, 110, 170, 230, 300, 370)],
        9: wind_up + release + [recover, reload],
    }


# ---- PyCharm: flute jab, bite, venom spit ----

SNAKE = (64, 25)  # where the design's 65x100 snake sits in the idle frame
PIVOT = (SNAKE[0] + 50, SNAKE[1] + 75)  # tail base
FLUTE = [(97, 72, 129, 87), (104, 87, 129, 101)]  # flute and tail, clear of the neck outline


def pycharm(cell):
    idle = cell(0, 0)
    body, flute = idle, blank()
    for box in FLUTE:
        flute.alpha_composite(only(idle, box))
        body = without(body, box)

    def snake(jab=0.0, head_x=0.0, head_y=0.0, cheeks=False):
        def offset(row):
            y = row - SNAKE[1]
            k = 1 if y <= 40 else ((76 - y) / 36) ** 1.4 if y < 76 else 0
            return round(head_x * k), round(head_y) if y <= 44 else 0

        out = shear(body, offset)
        # Rearing back lifts the head off the neck; repeat the row at the seam so no gap shows.
        seam = SNAKE[1] + 44
        for gap in range(-round(head_y)):
            dx, _ = offset(seam)
            out.alpha_composite(shear(only(body, (0, seam, CW, seam + 1)), lambda _: (dx, 0)), (0, -gap))
        out.alpha_composite(rotate(flute, jab, PIVOT))
        if cheeks:  # venom gathers before the spit
            draw = ImageDraw.Draw(out)
            x, y = SNAKE[0] + 47 + round(head_x), SNAKE[1] + 41 + round(head_y)
            draw.rectangle((x - 4, y - 2, x - 2, y - 1), fill=(184, 240, 74, 255))
            draw.rectangle((x - 1, y - 1, x, y - 1), fill=(184, 240, 74, 255))
        return out

    jab = [(0, 0), (130, -0.22), (200, 1.15), (270, 1.15), (470, 0)]
    bite = [(0, 0), (120, -5), (185, 15), (250, 15), (480, 0)]
    rear = [(0, 0), (200, -7), (235, 6), (320, 6), (600, 0)]
    duck = [(0, 0), (200, -3), (235, 1), (320, 1), (600, 0)]
    return {
        8: [snake(jab=kf(t, jab)) for t in (60, 130, 200, 260, 340, 430)],
        9: [snake(head_x=kf(t, bite)) for t in (60, 120, 190, 245, 330, 420)],
        10: [
            snake(head_x=kf(t, rear), head_y=kf(t, duck), cheeks=60 < t < 220)
            for t in (120, 215, 235, 300, 380, 480)
        ],
    }


def bake(name, build):
    for side in ("right", "left"):
        path = ASSETS / name / f"{name}_sheet_{side}.png"
        sheet = Image.open(path).convert("RGBA")

        def cell(row, column):
            image = sheet.crop((column * CW, row * CH, (column + 1) * CW, (row + 1) * CH))
            return ImageOps.mirror(image) if side == "left" else image

        rows = build(cell)
        out = Image.new("RGBA", (COLUMNS * CW, (max(rows) + 1) * CH))
        out.paste(sheet.crop((0, 0, COLUMNS * CW, BASE_ROWS * CH)), (0, 0))
        for row, frames in rows.items():
            for column, frame in enumerate(frames):
                out.paste(ImageOps.mirror(frame) if side == "left" else frame, (column * CW, row * CH))
        out.save(path, optimize=True)
        print(path.name, out.size)


if __name__ == "__main__":
    bake("intellij", intellij)
    bake("pycharm", pycharm)
