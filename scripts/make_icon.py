"""SAB Monitor's app icon, in Nova: Worldly's crystal icon made a rain radar.

A ball of clear crystal on deep space, as Worldly's globe and LotoLab's ball: its bevel lit icy towards the top left
and warm towards the bottom right, an icy glint with an anamorphic streak at its top left and a warm one with halation
at its bottom right. Inside, SAB's mark in Nova's materials: the radar's rings cut in clear glass, its sweep in the ice
light (solid at the leading edge, fading behind it), a raindrop in polished silver on the centre disc, and one blip in
amber, Nova's "needs a look": rain found. Haze, a few out-of-focus specks and film grain, as Worldly's.

Writes, from the repository root (needs numpy and Pillow):
  assets/android-icons/mipmap-*dpi/          the adaptive icon's layers (ic_launcher_{background,foreground}.webp) and
                                             the older launchers' icons (ic_launcher.webp, ic_launcher_round.webp)
  assets/android-icons/mipmap-anydpi-v26/    the adaptive icon (ic_launcher.xml, ic_launcher_round.xml)
  assets/android-icons/drawable/             the themed-icon silhouette (ic_launcher_monochrome.xml)
  public/icon.png, pwa-*.png, apple-touch-icon.png, favicon.ico   the web app's icons
scripts/android-setup.sh copies assets/android-icons into the Android project.

    python3 scripts/make_icon.py                 writes the icon
    python3 scripts/make_icon.py preview.png     also writes a preview under three launcher masks and small sizes
"""
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ICONS = os.path.join(ROOT, 'assets/android-icons')
PUBLIC = os.path.join(ROOT, 'public')

S = 1024                       # the adaptive icon's 108 dp canvas
cx = cy = S / 2
R = 0.255 * S                  # the ball (inside the 66 dp safe zone)
yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) + 0.5
dx, dy = xx - cx, yy - cy
d = np.hypot(dx, dy)
th = np.arctan2(dy, dx)
ang = (np.degrees(np.arctan2(dx, -dy)) + 360) % 360   # 0 at the top, clockwise
rng = np.random.default_rng(20261203)

ICE = np.array([0.80, 0.90, 1.00]); WHITE = np.ones(3); WARM = np.array([1.0, 0.63, 0.31])
HAL = np.array([1.0, 0.35, 0.18]); STREAK = np.array([0.55, 0.78, 1.0])
KEY = np.array([0x8F, 0xCB, 0xFF]) / 255.0       # Nova's light at rest
KEY_HOT = np.array([0xE9, 0xF6, 0xFF]) / 255.0
AMBER = np.array([0xEB, 0x94, 0x38]) / 255.0     # Nova's "needs a look"
AMBER_HOT = np.array([0xFF, 0xE2, 0xB8]) / 255.0
CHROME = [(0.0, np.array([1.0, 1.0, 1.0])), (0.42, np.array([0xE6, 0xEA, 0xF0]) / 255.0),
          (1.0, np.array([0xA3, 0xAC, 0xB8]) / 255.0)]

# the mark's proportions, in radii of the ball
DISC = 0.40                     # the centre disc, holding the drop
RINGS = (0.60, 0.78)            # the radar's rings, cut in the glass
SWEEP_IN, SWEEP_OUT = 0.44, 0.78
SWEEP = (262.0, 52.0)           # degrees, clockwise from the top: from its faded tail to its leading edge
BLIP = (24.0, 0.66, 0.058)      # the rain it found: angle, distance and size
DROP_H = 0.64                   # the drop's height, in diameters of the disc


def g(v, s):
    return np.exp(-(v / s) ** 2)


def blur(a, s):
    """About a gaussian of sigma s: three box blurs, along both axes."""
    r = max(1, int(s * 0.9))
    out = a.copy()
    for _ in range(3):
        for ax in (0, 1):
            c = np.cumsum(np.pad(out, [(r + 1, r) if i == ax else (0, 0) for i in range(out.ndim)], mode='edge'), axis=ax)
            hi = np.take(c, np.arange(2 * r + 1, 2 * r + 1 + out.shape[ax]), axis=ax)
            lo = np.take(c, np.arange(0, out.shape[ax]), axis=ax)
            out = (hi - lo) / (2 * r + 1)
    return out


def col(mask, colour):
    return mask[..., None] * colour[None, None, :]


def chrome(t):
    """Nova's polished silver at t (0 at the top of a figure, 1 at its foot)."""
    t = np.clip(t, 0, 1)[..., None]
    a0, c0 = CHROME[0]; a1, c1 = CHROME[1]; a2, c2 = CHROME[2]
    lo = c0 + (c1 - c0) * (t / a1)
    hi = c1 + (c2 - c1) * ((t - a1) / (a2 - a1))
    return np.where(t < a1, lo, hi)


def drop_outline(h, n=240):
    """A raindrop of height h centred on (0, 0), as points: a sharp tip at the top, round below."""
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        x = math.sin(t) * math.sin(t / 2) ** 1.15 * 0.7
        y = -math.cos(t)
        pts.append((x * h / 2, y * h / 2))
    # the round part's widest is below the middle: centre the drop's area, not its box
    ys = [p[1] for p in pts]
    shift = -(max(ys) + min(ys)) / 2 + 0.06 * h
    return [(x, y + shift) for x, y in pts]


# ---------------------------------------------------------------- the background: deep space, haze, specks, grain
bg = np.zeros((S, S, 3), np.float32) + np.array([0.016, 0.021, 0.034])
bg += col(np.exp(-((dx / (0.62 * S)) ** 2 + ((dy + 0.06 * S) / (0.55 * S)) ** 2)), np.array([0.05, 0.065, 0.095]))
bg += col(np.exp(-(((dx - 0.22 * S) / (0.3 * S)) ** 2 + ((dy - 0.24 * S) / (0.3 * S)) ** 2)), np.array([0.045, 0.026, 0.014]))
for i in range(22):
    px, py = rng.uniform(0.06, 0.94, 2) * S
    rad = rng.uniform(2.5, 10)
    c = ICE if rng.random() < 0.6 else WARM
    bg += col(g(np.hypot(xx - px, yy - py), rad) * rng.uniform(0.04, 0.14), c)

# ---------------------------------------------------------------- the crystal ball
inside = np.clip(R - d + 0.5, 0, 1)
diag = (dx + dy) / (2 * R)                               # -1 at the top left, +1 at the bottom right
glass = np.array([0.12, 0.15, 0.21])[None, None, :] * (1 - (diag[..., None] + 1) / 2) \
        + np.array([0.026, 0.03, 0.045])[None, None, :] * ((diag[..., None] + 1) / 2)
body_a = 0.9 * inside
light = np.zeros((S, S, 3), np.float32)
lit = np.clip(0.3 + 0.7 * (-(dx + dy) / (1.4 * R) + 0.35), 0.15, 1)   # how much a cut faces the light (top left)
perp = (dx - dy) / (2 * R)
light += col(g(diag + 0.48, 0.13) * np.clip(1 - np.abs(perp) * 1.4, 0, 1) * inside * 0.06, ICE)
light += col(g(np.hypot(dx - 0.42 * R, dy - 0.42 * R), 0.5 * R) * inside * 0.09, WARM)
w_ice = np.clip(np.cos(th + 0.75 * np.pi), 0, 1) ** 3
w_warm = np.clip(np.cos(th - 0.25 * np.pi), 0, 1) ** 4
bev = 0.11 * R
edge = g(d - R + 1.6, 2.8)
inner = g(d - (R - bev), 2.0) * 0.55
thick = np.clip((d - (R - bev)) / bev, 0, 1) * inside
rimcol = col(0.34 + 1.3 * w_ice, ICE) + col(1.05 * w_warm, WARM)
light += rimcol * (edge + inner)[..., None]
light += rimcol * (thick ** 2 * 0.22)[..., None]

post = []   # (mask, colour) laid over the toned picture: the light, the amber and the silver, solid

# ---------------------------------------------------------------- the radar's rings, cut in clear glass
for k, rr in enumerate(RINGS):
    r = rr * R
    light += col(g(d - r, 1.5) * (0.22 + 0.55 * lit) * (0.9 if k == 0 else 0.75), ICE)   # the cut's lit edge
    glass = glass * (1 - 0.35 * g(d - (r + 3.0), 2.0)[..., None])                         # its shadow just outside
# the cross hairs, fainter, between the disc and the outer ring
hair = (g(dx, 0.9) + g(dy, 0.9)) * np.clip(d - DISC * R - 6, 0, 1) * np.clip(RINGS[1] * R - d, 0, 1)
light += col(np.clip(hair, 0, 1) * (0.06 + 0.12 * lit), ICE)

# ---------------------------------------------------------------- the sweep, in the ice light
a0, a1 = SWEEP
span = (a1 - a0) % 360
t_ang = ((ang - a0) % 360) / span                         # 0 at the tail, 1 at the leading edge
in_span = (((ang - a0) % 360) <= span)
r_in, r_out = SWEEP_IN * R, SWEEP_OUT * R
band = np.clip(d - r_in + 0.5, 0, 1) * np.clip(r_out - d + 0.5, 0, 1)
lead = np.clip((a1 - ang + 360) % 360 * math.pi / 180 * d + 0.5, 0, 1) * in_span   # anti-aliased leading edge
fade = np.clip(t_ang, 0, 1) ** 1.5 * in_span
m_sweep = band * fade * lead
# the leading edge: a hot line of light along it
edge_d = ((a1 - ang + 360) % 360) * math.pi / 180 * d
edge_line = g(edge_d - 1.2, 2.2) * band * in_span
tt = np.clip((-(dx + dy) / (2 * r_out) + 0.5), 0, 1)
sweep_col = KEY[None, None, :] * (0.88 + 0.12 * tt[..., None])
hot = np.clip(edge_line * 0.9, 0, 1)[..., None]
# solid at the leading edge, thinning to the glass behind it, as a radar's afterglow
post.append((np.clip(m_sweep ** 1.25 * 0.88 + edge_line * 0.9, 0, 1), sweep_col * (1 - hot) + KEY_HOT[None, None, :] * hot))
light += blur(col(m_sweep, KEY), 16) * 0.3 + blur(col(edge_line, KEY), 10) * 0.55

# ---------------------------------------------------------------- the blip: rain found, in amber
ba, br, bs = BLIP
bx = cx + br * R * math.sin(math.radians(ba))
by = cy - br * R * math.cos(math.radians(ba))
bd = np.hypot(xx - bx, yy - by)
brad = bs * R
m_blip = np.clip(brad - bd + 0.5, 0, 1)
core = g(bd, brad * 0.45)
post.append((m_blip, AMBER[None, None, :] * (1 - core[..., None] * 0.7) + AMBER_HOT[None, None, :] * (core[..., None] * 0.7)))
light += col(g(bd, brad * 2.4), AMBER) * 0.32 + col(g(bd, brad * 5.5), AMBER) * 0.08

# ---------------------------------------------------------------- the centre disc: a polished face, its edge cut
rd = DISC * R
disc = np.clip(rd - d + 0.5, 0, 1)
light += col(disc * (0.035 + 0.07 * np.clip(-(dx + dy) / (2 * rd) + 0.5, 0, 1)), ICE)
light += col(g(d - rd, 2.4) * lit * 0.95, ICE)
glass = glass * (1 - 0.45 * g(d - (rd - 4.5), 2.4)[..., None])

# ---------------------------------------------------------------- the drop, in polished silver, a shadow under it
big = 4
drop_h = DROP_H * 2 * rd
pts = drop_outline(drop_h)
mask = Image.new('L', (S * big, S * big), 0)
ImageDraw.Draw(mask).polygon([((cx + x) * big, (cy + y) * big) for x, y in pts], fill=255)
drop = np.asarray(mask.resize((S, S), Image.LANCZOS), np.float32) / 255.0
top = cy + min(p[1] for p in pts)
shadow = blur(np.roll(drop, 5, axis=0), 4) * 0.7
glass = glass * (1 - shadow[..., None] * disc[..., None])
# a highlight on its round part, up and to the left, as polished metal
hl = g(np.hypot(xx - (cx - 0.16 * drop_h), yy - (cy + 0.12 * drop_h)), 0.07 * drop_h) * drop
post.append((drop, np.clip(chrome((yy - top) / drop_h) + hl[..., None] * 0.25, 0, 1)))


# ---------------------------------------------------------------- the glints, as Worldly's
def star(x0, y0, core, halo, spikes_h, spikes_v, tint, halo_col, strength):
    out = np.zeros((S, S, 3), np.float32)
    rr = np.hypot(xx - x0, yy - y0)
    out += col(g(rr, core) * 2.2 * strength, WHITE)
    out += col(g(rr, halo) * 0.55 * strength, halo_col)
    out += col(g(rr, halo * 3.4) * 0.12 * strength, halo_col)
    ax, ay = np.abs(xx - x0), np.abs(yy - y0)
    out += col(g(yy - y0, 1.6) * np.exp(-ax / spikes_h) * 0.9 * strength, tint)
    out += col(g(xx - x0, 1.4) * np.exp(-ay / spikes_v) * 0.6 * strength, halo_col)
    return out


k = 0.7071
ix, iy = cx - R * k, cy - R * k
wx, wy = cx + R * k, cy + R * k
light += star(ix, iy, 6, 28, 270, 55, STREAK, ICE, 1.0)
light += col(g(yy - iy, 2.2) * np.exp(-np.abs(xx - ix) / 640) * 0.22, STREAK)   # the anamorphic streak
light += star(wx, wy, 6, 26, 180, 42, WARM, WARM, 0.85)
light += col(g(np.hypot(xx - wx, yy - wy) - 58, 13) * 0.07, HAL)                 # halation round the warm one
light += col(g(np.hypot(xx - wx, yy - wy), 95) * 0.08, WARM)

# bloom: the brightest light spreads a little into the haze
lum = light.max(axis=2)
light += blur(light * np.clip(lum - 0.6, 0, None)[..., None], 18) * 0.6


# ---------------------------------------------------------------- the two layers
def tone(x):
    return 1 - np.exp(-1.3 * x)


grain = rng.normal(0, 1, (S, S)).astype(np.float32)
bg_t = tone(bg) + grain[..., None] * 0.011
fg_p = glass * body_a[..., None] + light                     # premultiplied light over the glass
fg_p = tone(fg_p) + grain[..., None] * 0.008 * inside[..., None]
fg_a = np.clip(body_a + (1 - body_a) * np.clip(tone(light).max(axis=2), 0, 1), 0, 1)
for m, c in post:                                            # the solid light, amber and silver, over the ball
    fg_p = fg_p * (1 - m[..., None]) + c * m[..., None]
    fg_a = fg_a * (1 - m) + m


def chroma(img, amt=0.0022):
    """A touch of colour fringe: red a hair outward, blue a hair inward, from the centre."""
    out = img.copy()
    for ch, s in ((0, 1 + amt), (2, 1 - amt)):
        sx = np.clip(cx + (xx - cx) / s - 0.5, 0, S - 1.001)
        sy = np.clip(cy + (yy - cy) / s - 0.5, 0, S - 1.001)
        x0, y0 = sx.astype(int), sy.astype(int)
        fx, fy = sx - x0, sy - y0
        a = img[..., ch]
        out[..., ch] = (a[y0, x0] * (1 - fx) * (1 - fy) + a[y0, x0 + 1] * fx * (1 - fy)
                        + a[y0 + 1, x0] * (1 - fx) * fy + a[y0 + 1, x0 + 1] * fx * fy)
    return out


fg_p = chroma(fg_p)
comp = bg_t * (1 - fg_a[..., None]) + fg_p


def img(a):
    return Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))


fg_c = np.where(fg_a[..., None] > 1e-4, fg_p / np.maximum(fg_a[..., None], 1e-4), 0)
fg_img = Image.fromarray((np.clip(np.dstack([np.clip(fg_c, 0, 1), fg_a]), 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')
bg_img, comp_img = img(bg_t), img(comp)


def masked(picture, size, shape):
    """The icon at `size` px inside a launcher's mask (the 72 dp of the 108 that show), transparent round it."""
    inset = int(round(S * 18 / 108))
    crop = picture.crop((inset, inset, S - inset, S - inset)).resize((size, size), Image.LANCZOS)
    m = Image.new('L', (size * 4, size * 4), 0)
    dr = ImageDraw.Draw(m)
    if shape == 'circle':
        dr.ellipse((0, 0, size * 4 - 1, size * 4 - 1), fill=255)
    else:
        dr.rounded_rectangle((0, 0, size * 4 - 1, size * 4 - 1), radius=int(size * 4 * 0.22), fill=255)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    out.paste(crop, (0, 0), m.resize((size, size), Image.LANCZOS))
    return out


# ---------------------------------------------------------------- Android
for name, f in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
    n = int(round(108 * f))
    folder = os.path.join(ICONS, 'mipmap-' + name)
    os.makedirs(folder, exist_ok=True)
    for old in os.listdir(folder):
        if old.startswith('ic_launcher'):
            os.remove(os.path.join(folder, old))
    bg_img.resize((n, n), Image.LANCZOS).save(os.path.join(folder, 'ic_launcher_background.webp'), lossless=True, method=6)  # keeps the grain
    fg_img.resize((n, n), Image.LANCZOS).save(os.path.join(folder, 'ic_launcher_foreground.webp'), quality=94, method=6)
    legacy = int(round(48 * f))
    masked(comp_img, legacy, 'rounded').save(os.path.join(folder, 'ic_launcher.webp'), quality=94, method=6)
    masked(comp_img, legacy, 'circle').save(os.path.join(folder, 'ic_launcher_round.webp'), quality=94, method=6)

os.makedirs(os.path.join(ICONS, 'mipmap-anydpi-v26'), exist_ok=True)
ADAPTIVE = '''<?xml version="1.0" encoding="utf-8"?>
<!-- SAB Monitor's icon (Nova; drawn by scripts/make_icon.py): the crystal ball on deep space, and its silhouette for
     themed icons. -->
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@drawable/ic_launcher_monochrome" />
</adaptive-icon>
'''
for name in ('ic_launcher.xml', 'ic_launcher_round.xml'):
    with open(os.path.join(ICONS, 'mipmap-anydpi-v26', name), 'w') as f:
        f.write(ADAPTIVE)


# ---------------------------------------------------------------- the themed icon: the ball, rings, sweep, blip, drop
def monochrome():
    u = 108 / S                                   # dp per pixel
    c, rb = 54.0, R * u
    fmt = lambda v: ('%.2f' % v).rstrip('0').rstrip('.')

    def circle(r):
        return 'M%s,%sa%s,%s 0,1 1,%s,0a%s,%s 0,1 1,%s,0z' % (fmt(c - r), fmt(c), fmt(r), fmt(r), fmt(2 * r), fmt(r), fmt(r), fmt(-2 * r))

    def pol(a, r):
        return c + r * math.sin(math.radians(a)), c - r * math.cos(math.radians(a))

    ball = rb - 1.0
    rings = ''.join(circle(rr * rb) for rr in RINGS)
    # the sweep as a solid sector of the band, from halfway along its fade to its leading edge
    s0, s1 = (SWEEP[1] - 0.45 * ((SWEEP[1] - SWEEP[0]) % 360)), SWEEP[1]
    ri, ro = SWEEP_IN * rb, SWEEP_OUT * rb
    p0, p1, p2, p3 = pol(s0, ro), pol(s1, ro), pol(s1, ri), pol(s0, ri)
    large = 1 if (s1 - s0) % 360 > 180 else 0
    sweep = 'M%s,%sA%s,%s 0 %d 1 %s,%sL%s,%sA%s,%s 0 %d 0 %s,%sz' % (
        fmt(p0[0]), fmt(p0[1]), fmt(ro), fmt(ro), large, fmt(p1[0]), fmt(p1[1]),
        fmt(p2[0]), fmt(p2[1]), fmt(ri), fmt(ri), large, fmt(p3[0]), fmt(p3[1]))
    bxy = pol(BLIP[0], BLIP[1] * rb)
    br_ = BLIP[2] * rb * 1.3
    blip = 'M%s,%sa%s,%s 0,1 1,%s,0a%s,%s 0,1 1,%s,0z' % (fmt(bxy[0] - br_), fmt(bxy[1]), fmt(br_), fmt(br_), fmt(2 * br_), fmt(br_), fmt(br_), fmt(-2 * br_))
    dpts = drop_outline(drop_h * u)
    drop_path = 'M' + 'L'.join('%s,%s' % (fmt(c + x), fmt(c + y)) for x, y in dpts[::3]) + 'z'
    return f'''<?xml version="1.0" encoding="utf-8"?>
<!-- The themed-icon silhouette (generated by scripts/make_icon.py): the ball, the radar's rings, its sweep with the
     blip cut out of it, and the disc with the drop cut out of it -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
    <path android:fillColor="#00000000" android:strokeColor="#FFFFFFFF" android:strokeWidth="1.6"
        android:pathData="{circle(ball)}" />
    <path android:fillColor="#00000000" android:strokeColor="#FFFFFFFF" android:strokeWidth="0.9"
        android:pathData="{rings}" />
    <path android:fillColor="#FFFFFFFF" android:fillType="evenOdd" android:pathData="{sweep}{blip}" />
    <path android:fillColor="#FFFFFFFF" android:fillType="evenOdd"
        android:pathData="{circle(DISC * rb)}{drop_path}" />
</vector>
'''


os.makedirs(os.path.join(ICONS, 'drawable'), exist_ok=True)
with open(os.path.join(ICONS, 'drawable/ic_launcher_monochrome.xml'), 'w') as f:
    f.write(monochrome())

# ---------------------------------------------------------------- the web app
comp_img.resize((512, 512), Image.LANCZOS).save(os.path.join(PUBLIC, 'icon.png'), optimize=True)
comp_img.resize((512, 512), Image.LANCZOS).save(os.path.join(PUBLIC, 'pwa-maskable-512x512.png'), optimize=True)
masked(comp_img, 512, 'rounded').save(os.path.join(PUBLIC, 'pwa-512x512.png'), optimize=True)
masked(comp_img, 192, 'rounded').save(os.path.join(PUBLIC, 'pwa-192x192.png'), optimize=True)
inset = int(round(S * 18 / 108))
comp_img.crop((inset, inset, S - inset, S - inset)).resize((180, 180), Image.LANCZOS).save(os.path.join(PUBLIC, 'apple-touch-icon.png'), optimize=True)
masked(comp_img, 256, 'circle').save(os.path.join(PUBLIC, 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (256, 256)])

# ---------------------------------------------------------------- a preview, if asked
if len(sys.argv) > 1:
    P = 512
    c = comp_img.resize((P, P), Image.LANCZOS)
    tiles = []
    for shape in ('circle', 'squircle', 'rounded'):
        m = Image.new('L', (P * 4, P * 4), 0)
        dr = ImageDraw.Draw(m)
        inset4 = int(P * 4 * 18 / 108)
        box = (inset4, inset4, P * 4 - inset4, P * 4 - inset4)
        if shape == 'circle':
            dr.ellipse(box, fill=255)
        elif shape == 'squircle':
            dr.rounded_rectangle(box, radius=int((box[2] - box[0]) * 0.36), fill=255)
        else:
            dr.rounded_rectangle(box, radius=int((box[2] - box[0]) * 0.18), fill=255)
        m = m.resize((P, P), Image.LANCZOS)
        t = Image.new('RGB', (P, P), (236, 236, 238))
        t.paste(c, (0, 0), m)
        tiles.append(t)
    small = [comp_img.crop((inset,) * 2 + (S - inset,) * 2).resize((s, s), Image.LANCZOS) for s in (48, 72, 96, 144)]
    sheet = Image.new('RGB', (P * 3 + 40, P + 180), (236, 236, 238))
    for i, t in enumerate(tiles):
        sheet.paste(t, (i * (P + 20), 0))
    x = 20
    for s in small:
        sheet.paste(s, (x, P + 20))
        x += s.width + 30
    sheet.save(sys.argv[1])
print('ok')
