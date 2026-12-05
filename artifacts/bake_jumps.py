#!/usr/bin/env python3
"""Bakes the airborne poses of IntelliJ, PyCharm, CLion and WebStorm into jump strips.

Their jump designs (<name>-jump.html) pose the idle art in code, so the frames are produced here
with the same numbers. GoLand's is made by bake_goland.py. Only what moves with the fighter is
baked: how high they are is the server's business, and what stays on the floor (the explosion, the
chrome puddle, the whirlwind, dust) is drawn by the display (src/render/jumpFx.ts). The designs
also crouch first and squash on landing; the game's jump has no time for either.

The left art is made like in bake_combos.py: mirrored, posed and mirrored back, so that the logo
stays readable.

Needs Pillow. Run from anywhere: python3 artifacts/bake_jumps.py
"""
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

from bake_combos import kf

ASSETS = Path(__file__).resolve().parent.parent / "frontend/public/assets/characters"
FRAMES = 12
SHEET_W, SHEET_H, SHEET_AX, SHEET_AY = 192, 128, 96, 124  # the idle frame being posed
WIDTH, AX = 192, 96  # of a jump cell; its height and feet line differ per character


def jround(v):
    return math.floor(v + 0.5)


def clamp(v, a=0.0, b=1.0):
    return max(a, min(b, v))


def ease(v):
    return 1 - (1 - v) ** 3


def times(takeoff, land, count=FRAMES):
    """The design's time at the middle of each frame, spread over its time in the air."""
    return [takeoff + (i + 0.5) / count * (land - takeoff) for i in range(count)]


def idle(name, side):
    """The first idle frame, facing right."""
    sheet = Image.open(ASSETS / name / f"{name}_sheet_{side}.png").convert("RGBA")
    cell = sheet.crop((0, 0, SHEET_W, SHEET_H))
    return ImageOps.mirror(cell) if side == "left" else cell


class Cell:
    """A jump frame, drawn on in the idle frame's coordinates (feet at 96, 124)."""

    def __init__(self, height, feet):
        self.image = Image.new("RGBA", (WIDTH, height))
        self.dx, self.dy = AX - SHEET_AX, feet - SHEET_AY

    def put(self, image, x=0, y=0):
        layer = Image.new("RGBA", self.image.size)
        layer.paste(image, (x + self.dx, y + self.dy))
        self.image.alpha_composite(layer)


def rows(cell, image, source, to):
    """Draws the rows [source] of [image] at to(y) = (dx, new y), stretching over any gap."""
    moved = [to(y) for y in source]
    for i, y in enumerate(source):
        dx, top = moved[i]
        bottom = moved[i + 1][1] if i + 1 < len(source) else top + 1
        row = image.crop((0, y, image.width, y + 1))
        for line in range(top, max(bottom, top + 1)):
            cell.put(row, dx, line)


# ---- IntelliJ: tucked legs, a flapping coat, his hands empty after throwing the tubes ----

LEG_B, LEG_F = (64, 106, 98, 126), (98, 106, 124, 126)
PIVOT_B, PIVOT_F = (84, 106), (108, 106)
BOOM, FALL, LAND = 770, 1300, 1620


def coat(image):
    """The coat hangs down past the cut. Its pixels, outline included, stay with the body."""
    def light(x, y):
        r, g, _, a = image.getpixel((x, y))
        return a > 0 and r > 100 and g > 115

    kept = set()
    for box in (LEG_B, LEG_F):
        for y in range(box[1], box[3]):
            for x in range(box[0], box[2]):
                if light(x, y):
                    kept.add((x, y))
    for x, y in list(kept):
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y + 1)):
            r, g, b, a = image.getpixel((nx, ny))
            if a and r + g + b < 60:
                kept.add((nx, ny))
    return kept


def intellij(source, t):
    base = source.copy()
    base.paste((0, 0, 0, 0), (119, 54, 125, 59))  # the tube he threw
    base.putpixel((120, 59), (0, 0, 0, 255))
    hem = coat(base)
    torso, legs = base.copy(), base.copy()
    for box in (LEG_B, LEG_F):
        torso.paste((0, 0, 0, 0), box)
    for pixel in hem:
        torso.putpixel(pixel, base.getpixel(pixel))
        legs.putpixel(pixel, (0, 0, 0, 0))

    def leg(box, pivot, angle):
        layer = Image.new("RGBA", base.size)
        layer.paste(legs.crop(box), box[:2])
        return layer.rotate(-math.degrees(angle), resample=Image.NEAREST, center=pivot,
                            translate=(0, -4))

    tuck_b = kf(t, [(BOOM, 0), (BOOM + 140, 0.5), (FALL, 0.5), (LAND - 60, 0)])
    tuck_f = kf(t, [(BOOM, 0), (BOOM + 140, -0.55), (FALL, -0.55), (LAND - 60, 0)])
    sink = jround(kf(t, [(BOOM, 3), (BOOM + 80, -1), (BOOM + 200, 0)]))

    body = Image.new("RGBA", base.size)
    layer = Cell(SHEET_H, SHEET_AY)
    layer.put(leg(LEG_B, PIVOT_B, tuck_b))

    def to(y):
        k = 1 if y < 100 else max(0, (106 - y) / 6)
        flap = jround(math.sin(t / 60 + y * 0.4) * 1.2) if 78 < y < 106 else 0
        return flap, y + jround(sink * k) - 4

    rows(layer, torso, range(SHEET_H), to)
    layer.put(leg(LEG_F, PIVOT_F, tuck_f))
    body.alpha_composite(layer.image)
    tilt = math.sin((t - BOOM) / 180) * 0.05
    return body.rotate(-math.degrees(tilt), resample=Image.NEAREST, center=(SHEET_AX, SHEET_AY))


def bake_intellij(side):
    source = idle("intellij", side)
    frames = []
    for t in times(BOOM, LAND):
        cell = Cell(160, 140)
        cell.put(intellij(source, t))
        frames.append(cell.image)
    return frames


# ---- PyCharm: uncoils into a straight spring and curls up again ----

SNAKE = (64, 25, 129, 125)  # the design's 65x100 snake in the idle frame
# The design stretches 74 pixels, which at the top of a jump puts its head behind the health bars.
NECK, STRAIGHT_LEN = 76, 48
NECK_X, NECK_W = 26, 7  # neck base in the sprite: center and half width
UNROLL, STRAIGHT, OFF, RECOIL, COILED, S_LAND = 650, 820, 830, 1180, 1420, 1560


def straightness(t):
    if t < UNROLL:
        return 0
    if t < STRAIGHT:
        return ease((t - UNROLL) / (STRAIGHT - UNROLL))
    if t < RECOIL:
        return 1
    if t < COILED:
        return 1 - ease((t - RECOIL) / (COILED - RECOIL))
    return 0


def snake_body(draw, cx, y0, y1, t):
    """The straight stretch of snake between the neck and the tail tip."""
    length = y1 - y0
    if length < 1:
        return
    for y in range(y0, y1 + 1):
        k = (y - y0) / length
        w = max(2, jround(NECK_W - k * 4.5))
        x = cx + jround(math.sin(t / 90 + k * 5) * 1.2 * k)
        draw.line((x - w - 1, y, x + w + 1, y), fill="#000000")
        draw.line((x - w, y, x + w, y), fill="#66ae4a")
        band = (y - y0 + int(t // 40)) % 7 < 2
        draw.line((x + 1, y, x + max(1, w - 1), y), fill="#a9963a" if band else "#ffe84d")
        draw.point((x - w, y), fill="#2b6e42")
        draw.point((x - w + 2, y), fill="#8fd16a")
    draw.rectangle((cx - 2, y1 + 1, cx + 1, y1 + 2), fill="#000000")
    draw.line((cx - 1, y1 + 1, cx, y1 + 1), fill="#66ae4a")


def pycharm(source, t, height, feet):
    snake = source.crop(SNAKE)
    out = Image.new("RGBA", (WIDTH, height))
    left, bottom = SNAKE[0], feet + 1
    s = straightness(t)
    stretched = jround(STRAIGHT_LEN * s)
    coil = jround((snake.height - NECK) * (1 - s))
    neck_y = bottom - coil - stretched

    def put(image, x, y):
        layer = Image.new("RGBA", out.size)
        layer.paste(image, (x, y))
        out.alpha_composite(layer)

    if coil > 0:
        put(snake.crop((0, NECK, snake.width, snake.height))
                 .resize((snake.width, coil), Image.NEAREST), left, bottom - coil)
    if stretched > 0:
        snake_body(ImageDraw.Draw(out), left + NECK_X, neck_y - 1, bottom - coil, t)
    squash = kf(t, [(UNROLL, 9), (UNROLL + 80, -3), (STRAIGHT, 0)])
    for y in range(NECK):
        k = (NECK - y) / NECK
        sway = jround(math.sin(t / (120 if t >= OFF else 320) - y * 0.06) * k * (1.5 if t >= OFF else 1)
                      * (1 - s * 0.6))
        row = snake.crop((0, y, snake.width, y + 1))
        top = neck_y - NECK + y + jround(squash * k)
        for line in range(2 if y < NECK - 1 else 1):
            put(row, left + sway, top + line)
    return out


def bake_pycharm(side):
    source = idle("pycharm", side)
    # It leaves the floor already uncoiling, so the first two frames show that.
    samples = [700, 790] + times(OFF, S_LAND, FRAMES - 2)
    return [pycharm(source, t, 184, 172) for t in samples]


# ---- CLion: a full somersault with a trail and a chrome shine ----

SEAL = (64, 26, 128, 125)  # the design's 64x99 seal in the idle frame
LAUNCH, FLIP0, FLIP1, C_LAND, TOP = 660, 760, 1160, 1330, 92
TINTS = [(33, 215, 137), (0, 154, 229), (237, 53, 140)]
SHINE = [(0.0, TINTS[0], 0.0), (0.25, TINTS[0], 0.6), (0.5, TINTS[1], 0.65), (0.75, TINTS[2], 0.6),
         (1.0, TINTS[2], 0.0)]


def in_out(v):
    return 2 * v * v if v < 0.5 else 1 - (-2 * v + 2) ** 2 / 2


def height_at(t):
    if t < LAUNCH or t >= C_LAND:
        return 0
    k = (t - LAUNCH) / (C_LAND - LAUNCH)
    return TOP * 4 * k * (1 - k)


def seal_pose(t):
    stretch = kf(t - LAUNCH, [(0, 0), (40, 1), (100, 0.4)]) if LAUNCH <= t < FLIP0 else 0
    turn = in_out((t - FLIP0) / (FLIP1 - FLIP0)) * 2 * math.pi if FLIP0 <= t < FLIP1 else 0
    return 1 - 0.08 * stretch, 1 + 0.12 * stretch, turn


def shine(seal, at):
    """The diagonal chrome reflection, [at] from 0 to 1 across the sprite."""
    out = seal.copy()
    pixels = out.load()
    start = at * (seal.width + seal.height) - seal.height
    for y in range(seal.height):
        for x in range(seal.width):
            r, g, b, a = pixels[x, y]
            u = ((x - start) + y) / 88
            if not a or not 0 <= u <= 1:
                continue
            for (u0, c0, a0), (u1, c1, a1) in zip(SHINE, SHINE[1:]):
                if u <= u1:
                    k = (u - u0) / (u1 - u0)
                    cover = a0 + (a1 - a0) * k
                    color = [c0[i] + (c1[i] - c0[i]) * k for i in range(3)]
                    pixels[x, y] = tuple(round(v + (c - v) * cover) for v, c in zip((r, g, b), color)) + (a,)
                    break
    return out


def place_seal(out, image, feet, pose, alpha=1.0):
    """Squashed about the feet and turned about the middle of the body."""
    sx, sy, turn = pose
    scaled = image.resize((round(image.width * sx), round(image.height * sy)), Image.NEAREST)
    turned = scaled.rotate(-math.degrees(turn), resample=Image.NEAREST, expand=True)
    if alpha < 1:
        turned.putalpha(turned.getchannel("A").point(lambda a: round(a * alpha)))
    center = feet - image.height * sy / 2
    layer = Image.new("RGBA", out.size)
    layer.paste(turned, (jround(SEAL[0] + image.width / 2 - turned.width / 2),
                         jround(center - turned.height / 2)))
    out.alpha_composite(layer)


def bake_clion(side):
    seal = idle("clion", side).crop(SEAL)
    tints = []
    for color in TINTS:
        tint = Image.new("RGBA", seal.size, color + (255,))
        tint.putalpha(seal.getchannel("A"))
        tints.append(tint)
    frames = []
    for t in times(LAUNCH, C_LAND):
        out = Image.new("RGBA", (WIDTH, 176))
        feet = 140
        if FLIP0 - 40 <= t < FLIP1 + 120:
            for i in (3, 2, 1):
                before = t - i * 45
                if before >= LAUNCH:
                    below = jround(height_at(t) - height_at(before))
                    place_seal(out, tints[i - 1], feet + below, seal_pose(before), 0.35 - i * 0.08)
        place_seal(out, shine(seal, ((t - LAUNCH + 60) % 420) / 420), feet, seal_pose(t))
        frames.append(out)
    return frames


# ---- WebStorm: the tail whips in the whirlwind ----

FIGURE_TOP, TAIL = 38, 58  # the spirit's first row in the idle frame, and where its tail starts
FUNNEL, W_LAND = 480, 1220


def bake_webstorm(side):
    source = idle("webstorm", side)
    frames = []
    for t in times(FUNNEL, W_LAND):
        spin = 0.6 * (1 - ease(clamp((t - FUNNEL) / 280))) * 0.5 * 1.2
        cell = Cell(160, 140)

        def to(y):
            row = y - FIGURE_TOP
            if row < TAIL:
                return 0, y
            wave = math.sin(t / (170 - spin * 75) - row * 0.25)
            return jround(wave * (1.6 + spin) * (row - TAIL) / 29), y

        rows(cell, source, range(SHEET_H), to)
        frames.append(cell.image)
    return frames


def save(name, side, frames):
    if side == "left":
        frames = [ImageOps.mirror(f) for f in frames]
    width, height = frames[0].size
    strip = Image.new("RGBA", (width * len(frames), height))
    for i, frame in enumerate(frames):
        strip.paste(frame, (i * width, 0))
    path = ASSETS / name / f"jump_{side}.png"
    strip.save(path, optimize=True)
    print(name, path.name, strip.size)


if __name__ == "__main__":
    for side in ("right", "left"):
        save("intellij", side, bake_intellij(side))
        save("pycharm", side, bake_pycharm(side))
        save("clion", side, bake_clion(side))
        save("webstorm", side, bake_webstorm(side))
