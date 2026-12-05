#!/usr/bin/env python3
"""Bakes GoLand's art from her design pages.

goland-character.html and goland-combo.html pose one still sprite in code, so the sheets, the
guard, the kunai, the error pop-up and the two portraits are produced here with the same numbers.
manifest.json is written by hand and not touched. The left art is the mirrored right art apart
from the logo, which is put back the right way round, as the design does.

Needs Pillow. Run from anywhere: python3 artifacts/bake_goland.py
"""
import base64
import io
import math
import re
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "frontend/public/assets/characters/goland"

# The sprite, and the cell it stands in. The cell is wider than the other characters' because her
# third hit dashes forward, and taller because she jumps.
SW, SH = 66, 117
CW, CH, COLUMNS = 336, 160, 8
AX, AY = 168, 156  # feet
LOGO_X, LOGO_Y, LOGO_W = 33, 18, 17
HIP, HIPB = (52, 77), (28, 85)
FLOW = [(0, 0, 30, 45), (0, 45, 33, 35), (0, 80, 20, 32)]  # ponytail and loose scarf ends
LEG_FRONT, LEG_BACK = (44, 79, 22, 38), (20, 84, 17, 33)
PURPLE = (163, 92, 245)
TINT = [(143, 79, 230), (47, 125, 255), (31, 199, 127)]
DASH = 80


def embedded(name):
    page = (HERE / "goland-character.html").read_text(encoding="utf-8")
    data = re.search(rf'{name}\.src="data:image/png;base64,([A-Za-z0-9+/=]+)"', page).group(1)
    return Image.open(io.BytesIO(base64.b64decode(data))).convert("RGBA")


SPRITE = embedded("spr")
LOGO_RED = embedded("logoRed")


def clamp(v, a=0.0, b=1.0):
    return max(a, min(b, v))


def jround(v):
    """JavaScript's Math.round."""
    return math.floor(v + 0.5)


def noise(n):
    k = math.sin(n * 127.1 + 311.7) * 43758.5453
    return k - math.floor(k)


def kf(t, keys):
    """The design's keyframe helper: eased out when rising, smooth when falling."""
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t <= t1:
            k = (t - t0) / (t1 - t0)
            e = 1 - (1 - k) ** 3 if v1 > v0 else k * k * (3 - 2 * k)
            return v0 + (v1 - v0) * e
    return keys[-1][1]


def blank(size=(CW, CH)):
    return Image.new("RGBA", size)


def box(rect):
    x, y, w, h = rect
    return (x, y, x + w, y + h)


def only(rects):
    out = blank((SW, SH))
    for rect in rects:
        out.paste(SPRITE.crop(box(rect)), rect[:2])
    return out


def without(rects):
    out = SPRITE.copy()
    for rect in rects:
        out.paste((0, 0, 0, 0), box(rect))
    return out


FLOW_LAYER = only(FLOW)
CORE_LAYER = without(FLOW + [LEG_FRONT, LEG_BACK])
LEG_F_LAYER = only([LEG_FRONT])
LEG_B_LAYER = only([LEG_BACK])


def silhouette():
    out = Image.new("RGBA", SPRITE.size, TINT[0] + (255,))
    out.putalpha(SPRITE.getchannel("A"))
    return out


SILHOUETTE = silhouette()


def up(y):
    """How much of a lean or bob row y takes: all above the hips, none at the knees."""
    return 1.0 if y <= 74 else (100 - y) / 26 if y < 100 else 0.0


def put(canvas, image, x, y):
    layer = blank(canvas.size)
    layer.paste(image, (x, y))
    canvas.alpha_composite(layer)


# ---- the figure ----

def figure(t, p):
    """One pose facing right. Returns the cell and where the logo ended up."""
    out = blank()
    x0 = AX - SW // 2 + jround(p.get("ox", 0))
    y0 = AY - SH + jround(p.get("oy", 0))
    lean, bob, drag = p.get("lean", 0), p.get("bob", 0), p.get("drag", 0)
    for y in range(SH):
        amp = 0 if p.get("still") else 0.6 + 2.2 * clamp((y - 8) / 90)
        off = jround(math.sin(t / 150 - y * 0.13) * amp + drag * clamp((y - 6) / 70) + lean * up(y))
        put(out, FLOW_LAYER.crop((0, y, SW, y + 1)), x0 + off, y0 + y + jround(bob * up(y)))

    def leg(layer, hip, angle, shift=0):
        cell = blank()
        top = y0 + jround(bob * 0.2)
        cell.paste(layer, (x0, top))
        if angle:  # canvas angles turn clockwise, Pillow's the other way
            cell = cell.rotate(-math.degrees(angle), resample=Image.NEAREST,
                               center=(x0 + hip[0], top + hip[1]), translate=(shift, 0))
        out.alpha_composite(cell)

    leg(LEG_B_LAYER, HIPB, p.get("legB", 0))
    for y in range(SH):
        put(out, CORE_LAYER.crop((0, y, SW, y + 1)), x0 + jround(lean * up(y)), y0 + y + jround(bob * up(y)))
    leg(LEG_F_LAYER, HIP, p.get("legF", 0), p.get("legShift", 0))
    if p.get("flash"):
        white = Image.new("RGBA", out.size, (255, 255, 255, 255))
        mixed = Image.blend(out, white, p["flash"])
        mixed.putalpha(out.getchannel("A"))
        out = mixed
    logo = (x0 + jround(lean) + LOGO_X, y0 + jround(bob) + LOGO_Y)
    if p.get("red"):
        put(out, LOGO_RED, *logo)
    return out, logo


def mirrored(cell, logo, p):
    out = ImageOps.mirror(cell)
    mx = CW - logo[0] - LOGO_W
    out.paste((0, 0, 0, 0), (mx, logo[1], mx + LOGO_W, logo[1] + LOGO_W))
    patch = LOGO_RED if p.get("red") else SPRITE.crop((LOGO_X, LOGO_Y, LOGO_X + LOGO_W, LOGO_Y + LOGO_W))
    if p.get("flash"):
        white = Image.new("RGBA", patch.size, (255, 255, 255, 255))
        mixed = Image.blend(patch, white, p["flash"])
        mixed.putalpha(patch.getchannel("A"))
        patch = mixed
    put(out, patch, mx, logo[1])
    return out


FLAT = 1.52  # radians, lying down
SLIDE = 64  # how far the lying body is moved back towards her feet


def toppled(cell, angle):
    """Turns the figure about its feet and keeps it on the floor.

    Turned about the feet alone she would lie wholly behind them, off the screen next to a wall,
    so she also slides forward as she falls.
    """
    if not angle:
        return cell
    out = cell.rotate(-math.degrees(angle), resample=Image.NEAREST, center=(AX, AY))
    sunk = max(0, out.getbbox()[3] - AY)
    lifted = blank()
    lifted.paste(out.crop((0, sunk, CW, CH)), (jround(-SLIDE * angle / FLAT), 0))
    return lifted


# ---- effects, in pixels from the feet ----

def faded(canvas, draw_it, alpha):
    if alpha <= 0:
        return
    layer = blank()
    draw_it(ImageDraw.Draw(layer))
    if alpha < 1:
        layer.putalpha(layer.getchannel("A").point(lambda a: round(a * alpha)))
    canvas.alpha_composite(layer)


def arc(draw, cx, cy, r, start, end, width, color):
    outer = r + width / 2
    draw.arc((cx - outer, cy - outer, cx + outer, cy + outer),
             math.degrees(start), math.degrees(end), fill=color, width=width)


def slash(canvas, rx, ry, k):
    cx, cy = AX + rx, AY + ry

    def paint(draw):
        for width, color in [(8, "#000000"), (6, "#f2ecff"), (2, "#ffffff")]:
            arc(draw, cx, cy, 24 + k * 10, -1.9 + k * 0.6, 1.1 + k * 0.6, width, color)
        arc(draw, cx - 5, cy, 18 + k * 10, -1.5 + k * 0.6, 0.9 + k * 0.6, 3, PURPLE + (255,))

    faded(canvas, paint, 1 - k * k)


def xslash(canvas, rx, ry, k):
    cx, cy = AX + rx, AY + ry
    size = 20 + k * 10

    def paint(draw):
        for dx, dy in [(1, 1), (1, -1)]:
            a, b = (cx - size * dx, cy - size * dy), (cx + size * dx, cy + size * dy)
            for width, color in [(8, "#000000"), (6, "#f2ecff"), (2, "#ffffff")]:
                draw.line([a, b], fill=color, width=width)
            draw.line([(a[0] + 2, a[1] + 3), (b[0] + 2, b[1] + 3)], fill=PURPLE + (255,), width=2)

    faded(canvas, paint, 1 - k * k)


def spark(canvas, d, rx, ry, color):
    if d < 0 or d > 220:
        return
    k = d / 220
    cx, cy = AX + rx, AY + ry

    def paint(draw):
        for i in range(10):
            a = i / 10 * 6.283 + 0.3
            near, far = 3 + k * 7, 8 + k * 18
            draw.line([(cx + math.cos(a) * near, cy + math.sin(a) * near),
                       (cx + math.cos(a) * far, cy + math.sin(a) * far)], fill=color, width=2)
        if d < 70:
            draw.rectangle((cx - 4, cy - 4, cx + 3, cy + 3), fill="#ffffff")

    faded(canvas, paint, 1 - k)


def dust(canvas, d, rx, away=1):
    if d < 0 or d > 380:
        return
    k = d / 380

    def paint(draw):
        for i in range(7):
            x = AX + rx - away * (20 + noise(i) * 40) * k
            y = AY - 2 - noise(i + 9) * 10 * k - k * 6
            s = jround(4 * (1 - k) + 1)
            draw.rectangle((x, y, x + s - 1, y + s - 1), fill="#7a7690" if i % 2 else "#a19cb8")

    faded(canvas, paint, (1 - k) * 0.8)


def glint(canvas, d, rx, ry):
    if d < 0 or d > 180:
        return
    r = jround(2 + math.sin(d / 180 * math.pi) * 8)
    x, y = AX + rx, AY + ry
    draw = ImageDraw.Draw(canvas)
    draw.rectangle((x - r, y, x + r, y), fill="#ffffff")
    draw.rectangle((x, y - r, x, y + r), fill="#ffffff")
    draw.rectangle((x - 1, y - 1, x + 1, y + 1), fill=PURPLE + (255,))
    draw.point((x, y), fill="#ffffff")


def speed_lines(canvas, d):
    if d < 180 or d > 330:
        return
    k = (d - 180) / 150
    for i in range(9):
        y = AY + jround(-100 + 80 * noise(i + 3))
        length = 20 + noise(i) * 40
        x = AX - 13 + 100 * noise(i + 7)
        faded(canvas, lambda draw: draw.rectangle((x - length, y, x, y), fill="#d9d2ff"), (1 - k) * 0.6)


def stars(canvas, t):
    draw = ImageDraw.Draw(canvas)
    for i in range(3):
        a = t / 260 + i * 2.094
        x, y = AX - 96 + SLIDE + math.cos(a) * 12, AY - 22 + math.sin(a) * 4
        draw.rectangle((x - 1, y, x + 1, y), fill="#ffe46b")
        draw.rectangle((x, y - 1, x, y + 1), fill="#ffe46b")


def motes(canvas, t):
    """The three-colored sparks around her while she celebrates."""
    for i in range(8):
        ph = (t / 1100 + noise(i)) % 1
        x = AX + (noise(i + 3) - 0.5) * 90
        y = AY - SH + 40 + noise(i + 6) * 60 - ph * 30
        faded(canvas, lambda draw: draw.rectangle((x, y, x + 1, y + 1), fill=TINT[i % 3] + (255,)), 1 - ph)


# ---- poses, in the design's milliseconds ----

def idle_pose(i):
    phase = i / 8 * 2 * math.pi
    return {"lean": math.sin(phase), "bob": jround(math.sin(phase) * 1.6)}


def walk_pose(i):
    phase = i / 6 * 2 * math.pi
    return {"legF": math.sin(phase) * 0.38, "legB": -math.sin(phase) * 0.38,
            "bob": -jround(abs(math.sin(phase)) * 2), "lean": 2, "drag": -3}


def slash_hit(d):
    return {
        "ox": kf(d, [(0, 0), (70, -3), (120, 10), (200, 10), (380, 0)]),
        "oy": -jround(math.sin(clamp((d - 60) / 120) * math.pi) * 4),
        "lean": kf(d, [(0, 0), (70, -4), (120, 8), (200, 8), (380, 0)]),
        "bob": kf(d, [(0, 0), (60, 2), (120, -1), (380, 0)]),
        "drag": kf(d, [(0, 0), (120, -6), (260, 0)]),
    }


def kick_hit(d):
    angle = kf(d, [(0, 0), (90, -0.7), (150, -1.45), (260, -1.45), (430, 0)])
    return {
        "ox": kf(d, [(0, 0), (150, 6), (300, 6), (460, 0)]),
        "oy": -jround(kf(d, [(0, 0), (60, -2), (150, 9), (260, 9), (400, 0)])),
        "lean": kf(d, [(0, 0), (150, -6), (260, -6), (440, 0)]),
        "bob": kf(d, [(0, 0), (60, 3), (150, 0)]),
        "drag": kf(d, [(0, 0), (150, -5), (300, 2), (440, 0)]),
        "legF": angle,
        "legShift": jround(-angle * 2),
    }


def dash_hit(d):
    return {
        "ox": kf(d, [(0, 0), (180, -5), (250, DASH), (520, DASH), (800, 0)]),
        "oy": -jround(kf(d, [(0, 0), (520, 0), (620, 10), (800, 0)])),
        "lean": kf(d, [(0, 0), (180, -6), (250, 9), (420, 9), (600, -3), (800, 0)]),
        "bob": kf(d, [(0, 0), (180, 4), (250, -1), (800, 0)]),
        "drag": kf(d, [(0, 0), (180, 4), (250, -9), (420, -2), (600, 6), (800, 0)]),
    }


THROWS = [620, 730, 840]


def barrage(d):
    if d < 600:
        k = clamp(d / 250)
        return {"lean": -4 * k, "bob": jround(3 * k), "drag": jround(-3 * k + math.sin(d / 60) * 2 * k)}
    e = d - 600
    flick = max([kf(d - t, [(0, 0), (40, 8), (110, 0)]) for t in THROWS if t <= d < t + 110] or [0])
    return {
        "ox": kf(e, [(0, 0), (600, -6), (850, 0)]),
        "oy": -jround(kf(e, [(0, 0), (120, 22), (450, 24), (600, 0)])),
        "lean": -2 + flick,
        "bob": kf(e, [(0, 0), (600, 0), (650, 4), (850, 0)]),
        "drag": jround(kf(e, [(0, 0), (120, 5), (450, 3), (600, -3), (850, 0)])),
    }


def hit_pose(d):
    return {
        "flash": 0.9 if d < 80 else 0,
        "ox": kf(d, [(0, 0), (60, -9), (200, -9), (420, 0)]),
        "lean": kf(d, [(0, 0), (60, -8), (200, -6), (420, 0)]),
        "bob": kf(d, [(0, 0), (60, 2), (420, 0)]),
        "drag": kf(d, [(0, 0), (60, 6), (300, 0)]),
    }


def ko_pose(d):
    return {
        "flash": 0.9 if d < 90 else 0,
        "red": d >= 90,
        "rot": -kf(d, [(0, 0), (150, 0), (650, 1.52)]),
        "ox": kf(d, [(0, 0), (650, -6)]),
        "oy": -jround(math.sin((d - 650) / 200 * math.pi) * 3 if 650 < d < 850 else 0),
        "drag": kf(d, [(0, 0), (300, 8), (700, 3)]),
        "lean": kf(d, [(0, 0), (150, -4)]),
        "still": d > 900,
    }


def win_pose(d):
    ph = d / 1400
    return {
        "oy": -jround(max(0, math.sin(ph * 6.283 * 2)) * 8),
        "lean": math.sin(ph * 6.283) * 3,
        "bob": jround(math.cos(ph * 12.566) * 2),
        "drag": jround(math.sin(ph * 12.566) * 4),
        "legF": -max(0, math.sin(ph * 12.566)) * 0.4,
    }


# ---- effects of each state; `under` goes behind the figure ----

def slash_fx(over, d):
    if 90 <= d < 310:
        slash(over, 44, -51, (d - 90) / 220)
    spark(over, d - 120, 57, -53, "#f2ecff")
    dust(over, d - 120, 10)


def kick_fx(over, d):
    spark(over, d - 150, 58, -49, "#fff3a0")
    dust(over, d - 40, 6)
    dust(over, d - 400, 6, -1)


def dash_under(under, t, d):
    speed_lines(under, d)
    if not 180 <= d < 420:
        return
    for i in range(1, 6):
        p = dash_hit(max(180, min(d, 250) - i * 16))
        x0 = AX - SW // 2 + jround(p["ox"])
        y0 = AY - SH + jround(p["oy"])
        ghost = blank()
        for y in range(SH):
            put(ghost, SILHOUETTE.crop((0, y, SW, y + 1)), x0 + jround(p["lean"] * up(y)), y0 + y)
        alpha = (0.45 - i * 0.07) * (1 - clamp((d - 250) / 170))
        ghost.putalpha(ghost.getchannel("A").point(lambda a, alpha=alpha: round(a * max(0, alpha))))
        under.alpha_composite(ghost)


def dash_fx(over, d):
    glint(over, d - 10, 25, -47)
    if 240 <= d < 500:
        xslash(over, DASH + 49, -55, (d - 240) / 260)
    spark(over, d - 250, DASH + 49, -55, PURPLE + (255,))
    dust(over, d - 180, -6)
    dust(over, d - 250, DASH, -1)


def sheet_rows():
    """Per row: a list of (hair time, pose, under(canvas), over(canvas))."""
    nothing = None

    def frames(times, pose, over=nothing, under=nothing):
        return [
            (d, pose(d),
             (lambda c, d=d: under(c, d, d)) if under else None,
             (lambda c, d=d: over(c, d)) if over else None)
            for d in times
        ]

    hair = 2 * math.pi * 150  # one wave of the hair, in ms
    return [
        # 0 IDLE
        [(i / 8 * hair, idle_pose(i), None, None) for i in range(8)],
        # 1 WALK
        [(i / 6 * hair, walk_pose(i), None, None) for i in range(6)],
        # 2 BLOCK
        [(i / 2 * hair, {"lean": -3, "bob": 3, "legF": -0.12, "drag": 2}, None, None) for i in range(2)],
        # 3-5 the combo
        frames([40, 85, 120, 180, 250, 340], slash_hit, slash_fx),
        frames([50, 100, 165, 230, 320, 420], kick_hit, kick_fx),
        frames([60, 180, 225, 262, 340, 460, 620, 740], dash_hit, dash_fx, dash_under),
        # 6 ULT: two of charging, the leap, throwing, between throws, falling twice, landing
        frames([150, 390, 610, 770, 715, 1100, 1180, 1250], barrage,
               lambda c, d: (glint(c, d - 300, 25, -47), dust(c, d - 610, 0), dust(c, d - 1200, -4, -1))),
        # 7 HITSTUN
        frames([40, 120, 300], hit_pose),
        # 8 KO
        frames([40, 150, 300, 450, 650, 1000], ko_pose, lambda c, d: stars(c, d) if d > 700 else None),
        # 9 WIN
        frames([i * 175 for i in range(8)], win_pose, motes),
    ]


def bake_sheets():
    rows = sheet_rows()
    right = blank((COLUMNS * CW, len(rows) * CH))
    left = blank((COLUMNS * CW, len(rows) * CH))
    for row, frames in enumerate(rows):
        for column, (t, pose, under, over) in enumerate(frames):
            body, logo = figure(t, pose)
            below, above = blank(), blank()
            if under:
                under(below)
            if over:
                over(above)
            angle = pose.get("rot", 0)
            for sheet, cells in [
                (right, [below, toppled(body, angle), above]),
                (left, [ImageOps.mirror(below), toppled(mirrored(body, logo, pose), -angle), ImageOps.mirror(above)]),
            ]:
                out = blank()
                for cell in cells:
                    out.alpha_composite(cell)
                sheet.paste(out, (column * CW, row * CH))
    save(right, "goland_sheet_right.png")
    save(left, "goland_sheet_left.png")
    return right


# ---- the loose pieces ----

def save(image, name):
    path = OUT / name
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, optimize=True)
    print(name, image.size)


def bake_shield():
    """The guard in front of her: 20x82 per frame, its left edge 24 ahead of the feet, its top 95 up."""
    strip = blank((40, 82))
    px, py = 16, 38
    for frame in range(2):
        cell = blank((20, 82))
        ImageDraw.Draw(cell).rectangle((0, 0, 15, 79), fill=PURPLE + (38,))
        draw = ImageDraw.Draw(cell)
        for j in range(-4, 5):
            x, y = px - jround(abs(j) * 1.5), py + j * 9
            draw.rectangle((x - 2, y - 1, x + 2, y + 7), fill="#000000")
            draw.rectangle((x - 1, y, x + 1, y + 6), fill="#c9a9ff" if frame and j % 2 else "#8f4fe6")
        strip.paste(cell, (frame * 20, 0))
    save(strip, "fx/shield_right.png")
    flipped = blank((40, 82))
    for frame in range(2):
        flipped.paste(ImageOps.mirror(strip.crop((frame * 20, 0, frame * 20 + 20, 82))), (frame * 20, 0))
    save(flipped, "fx/shield_left.png")


KW, KH = 48, 28


def kunai(glow):
    """Blade forward, purple grip, green ring; the design draws it 1.6 times its own numbers."""
    cell = blank((KW, KH))
    cx, cy, s = KW // 2, KH // 2, 1.6
    if glow:
        halo = blank((KW, KH))
        draw = ImageDraw.Draw(halo)
        for r in range(14, 0, -2):
            reach = r * s
            draw.ellipse((cx - reach, cy - reach * 0.6, cx + reach, cy + reach * 0.6),
                         fill=(190, 140, 255, round(140 * (1 - r / 16))))
        cell.alpha_composite(halo)
    draw = ImageDraw.Draw(cell)

    def point(x, y):
        return (cx + x * s, cy + y * s)

    def rect(x, y, w, h, color):
        draw.rectangle((*point(x, y), cx + (x + w) * s - 1, cy + (y + h) * s - 1), fill=color)

    rect(-13, -3, 15, 6, "#000000")
    draw.polygon([point(2, -5), point(14, 0), point(2, 5)], fill="#000000")
    draw.polygon([point(3, -3), point(11, 0), point(3, 3)], fill="#d8dcf0")
    rect(3, -1, 6, 1, "#ffffff")
    rect(-9, -2, 11, 4, "#6a3cc0")
    for x in range(-8, 2, 3):
        rect(x, -2, 1, 4, "#8f4fe6")
    ring = [*point(-15, -3), *point(-9, 3)]
    draw.ellipse(ring, outline="#000000", width=3)
    draw.ellipse([ring[0] + 1, ring[1] + 1, ring[2] - 1, ring[3] - 1], outline="#1fc77f", width=1)
    return cell


def bake_kunai():
    for side in ("right", "left"):
        strip = blank((2 * KW, KH))
        for frame in range(2):
            cell = kunai(frame == 0)
            strip.paste(ImageOps.mirror(cell) if side == "left" else cell, (frame * KW, 0))
        save(strip, f"fx/kunai_{side}.png")


def bake_popup():
    """The design's pop-up, with its line broken in two so that it fits over a fighter."""
    font = ImageFont.load_default()
    lines = ["fatal error: all goroutines", "are asleep - deadlock!"]
    measure = ImageDraw.Draw(blank((1, 1)))
    measure.fontmode = "1"
    width = max(math.ceil(measure.textlength(line, font=font)) for line in lines) + 14
    height = len(lines) * 12 + 8
    image = Image.new("RGBA", (width + 4, height + 4), "#000000")
    draw = ImageDraw.Draw(image)
    draw.fontmode = "1"  # hard pixel edges, like the rest of the art
    draw.rectangle((2, 2, width + 1, height + 1), fill="#1b1d27")
    draw.rectangle((2, 2, 4, height + 1), fill="#e5484d")
    for i, line in enumerate(lines):
        draw.text((10, 6 + i * 12), line, font=font, fill="#e8e8ef")
    save(image, "fx/error_popup.png")


def bake_portraits(sheet):
    save(SPRITE.crop((24, 4, 58, 42)), "hud.png")
    save(sheet.crop((AX - 37, AY - SH, AX + 37, AY - 1)), "portrait.png")


if __name__ == "__main__":
    right = bake_sheets()
    bake_shield()
    bake_kunai()
    bake_popup()
    bake_portraits(right)
