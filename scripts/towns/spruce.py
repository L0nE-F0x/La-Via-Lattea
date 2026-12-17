"""Needle sprays for the secondary boughs of an Alpine spruce."""

from math import cos, pi, sin


def plume(rng, frost, species="peccio"):
    import numpy as np
    from PIL import Image, ImageDraw, ImageFilter

    canvas = Image.new("RGBA", (1024, 512))
    draw = ImageDraw.Draw(canvas)
    leaves = [(26, 55, 51), (32, 67, 60), (44, 82, 69), (59, 91, 71), (97, 114, 93)]

    if species == "fir":
        leaves = [(19, 49, 48), (37, 71, 64), (50, 88, 79), (76, 106, 90), (109, 124, 108)]
    elif species == "cembra":
        leaves = [(26, 54, 41), (38, 66, 48), (55, 86, 61), (66, 96, 63), (92, 113, 83)]

    def line(a, b, r, colour):
        draw.line([a, b], colour, max(1, round(r)))

    def point(p, a, r):
        return p[0] + cos(a) * r, p[1] + sin(a) * r

    def spray(at, angle, length, tone):
        # Pendulous twigs. An outer tier of younger needles is lighter.
        x, y = at
        end = point(at, angle, length)
        line(at, end, 7, leaves[0])
        for k in range(32):
            t = k / 32
            p = (x + (end[0] - x) * t, y + (end[1] - y) * t)
            for s in [-1, 1]:
                v = angle + s * rng.uniform(0.14, 1.032)
                r = rng.uniform(14.0, 39.0) * (1.12 - 0.41 * t)
                if species == "cembra":
                    r *= 1.35
                    v = angle + (v - angle) * 0.74
                if species == "fir":
                    v = angle + (v - angle) * 1.23
                ink = min(len(leaves) - 1, rng.randrange(tone, 4) + int(t > 0.8))
                line(p, point(p, v, r), rng.uniform(1.34, 4.7), leaves[ink])
        return end

    def stem(t):
        if species == "cembra":
            return 14 + 925 * t, 262 + 34 * sin(4 * t) - 32 * t
        if species == "fir":
            return 14 + 927 * t, 249 + 16 * sin(t * pi)
        return 14 + 929 * t, 244 + 44 * sin(t * pi) + 25 * t

    clusters = 34 if species == "peccio" else 23
    for j in range(clusters):
        t = (j + rng.random()) / (clusters + 2)
        a = stem(t)
        if j > 0:
            line(stem(t - (0.041 if species == "peccio" else 0.072)), a, 21 - t * 15, (63, 48, 32))
        for s in [1, -1]:
            angle = rng.uniform(0.67, 1.35) * s + 0.14
            base = rng.uniform(117, 206) * (1.03 - 0.52 * t)
            spray(a, angle, base, 1)
            for j2 in range(6 if species == "peccio" else 4):
                x = point(a, angle, j2 * (0.113 if species == "peccio" else 0.192) * base)
                v = angle + (-0.65 if j2 % 2 else 0.54)
                spray(x, v, base * rng.uniform(0.23, 0.46), 0 if s > 0 else 2)
    spray(stem(0.87), -0.13, 115, 2)

    # Catch snow on the actual fan of needles. A field of connected ridges
    # leaves individual dark sprays breaking through the windward edge.
    def noise(w, h):
        field = Image.frombytes("L", (w, h), rng.randbytes(w * h))
        return (
            np.asarray(field.resize(canvas.size, Image.Resampling.BICUBIC), dtype=np.float32) / 255 - 0.5
        )

    twigs = np.array(canvas, dtype=np.float32) / 255
    support = (
        np.asarray(canvas.getchannel("A").filter(ImageFilter.GaussianBlur(10)), dtype=np.float32) / 255
    )
    y, x = np.mgrid[:512, :1024]
    offset = noise(7, 3) * 0.52 + noise(15, 7) * 0.35 + noise(29, 11) * 0.2
    ridge = 0.64 - 0.0021 * y + 0.00011 * x + offset + 0.125 * noise(88, 36) + 0.19 * noise(164, 80)
    extent = ridge + frost * 0.77 - 0.603 + (support - 1) * 0.26
    powder = np.clip(extent * 8 + 0.19, 0, 1) * np.clip((support - 0.21) * 4, 0, 1)
    colour = (
        np.array([0.77, 0.842, 0.924])
        + np.clip(extent[:, :, None] * 0.68, -0.21, 0.12)
        + noise(450, 269)[:, :, None] * 0.13
    )
    if species != "peccio":
        # Let the sprays separate towards the light. Avoid abrupt clips
        # around rectangular quads, especially in heavy snow.
        edge = np.minimum.reduce([512 - y, 1024 - x, y, x])
        fade = np.clip((edge - 8) * 0.067, 0, 1)
        powder *= fade
        twigs[:, :, 3] *= fade
        colour *= (0.74 + x / 3090 + noise(15, 13) * 0.086)[:, :, None]
        twigs[:, :, :3] *= (0.84 + x / 2590)[:, :, None]
    top = np.maximum(twigs[:, :, 3], powder)
    rgba = np.dstack([twigs[:, :, :3] * (1 - powder[:, :, None]) + colour * powder[:, :, None], top])
    atlas = Image.fromarray(np.clip(rgba * 255, 0, 255).astype("uint8"))
    return atlas.resize((512, 256), Image.Resampling.LANCZOS)
