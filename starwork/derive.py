"""Identify compact, star-like sources in the public Hubble M16 composite."""

from hashlib import sha256
from pathlib import Path

import cv2
import numpy as np

M = Path(__file__).resolve().parent
source = M / "heic1501a.tif"
with source.open("rb") as image:
    digest = sha256()
    while block := image.read(1024 * 1024):
        digest.update(block)
if (
    digest.hexdigest()
    != "eaaae93a1d671808add79216c5c12a229218fb5d8a7c8e8931ba01b3d8a46b2a"
):
    raise ValueError("Use the original HEIC1501a TIFF as described in README.md.")
rgb = cv2.cvtColor(cv2.imread(str(source)), cv2.COLOR_BGR2RGB)
ny, nx = rgb.shape[:2]
light = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
# Weight red excess as most sources in these narrowband filters are red.
field = cv2.addWeighted(light, 0.6, rgb[:, :, 0], 0.4, 0)


def blur(field, sigma):
    return cv2.GaussianBlur(field, (0, 0), sigma)


# Find unresolved sources.
small = blur(field, 1.0)
dog = cv2.subtract(small, blur(field, 3.2))
y, x = np.nonzero(
    (dog >= 8)
    & (dog == cv2.dilate(dog, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))))
)
centers = list(zip(x, y, np.full_like(x, 1)))
# Find resolved, saturated cores.
n, labels, stats, c = cv2.connectedComponentsWithStats((light >= 229).astype(np.uint8))
for (xc, yc), (x, y, w, h, area) in zip(c[1:], stats[1:]):
    if area >= 18 and max(w / h, h / w) < 1.65 and area > w * h * 0.15:
        centers.append((round(xc), round(yc), np.sqrt(area / np.pi)))
del labels, dog
print("Peak and component candidates", len(centers))
# Measure 16 radial profiles of pre-smoothed intensity per source.
angle = 2 * np.pi * (np.arange(16) + 0.5) / 16.0
ux, uy = np.cos(angle), np.sin(angle)


def ring(x, y, radius):
    return small[
        y + np.rint(radius * uy).astype(int), x + np.rint(radius * ux).astype(int)
    ].astype(float)


def measure(x, y, s):
    """Return a local centroid, flux and color when a peak is consistent with a compact star.

    The scale s is an equivalent radius for resolved cores or one pixel for faint peaks.
    """
    unit = max(1, s / 2)
    cut = int(np.ceil(10 * unit))
    if min(y, ny - 1 - y, x, nx - 1 - x) < cut:
        return None
    level = float(small[y, x])
    around = (ring(x, y, 6 * unit) + ring(x, y, 8 * unit) + ring(x, y, 10 * unit)) / 3
    bg = np.median(around)
    contrast = level - bg
    if contrast < 16 or (level - around.max()) < contrast * 0.26:
        return None
    inner = ring(x, y, 3 * unit)
    if np.median(inner) > level - 0.20 * contrast:
        return None
    if inner.std() > contrast * 0.225 or around.std() > contrast * 0.22:
        return None
    patch = rgb[y - cut : y + cut + 1, x - cut : x + cut + 1]
    yy, xx = np.mgrid[-cut : cut + 1, -cut : cut + 1]
    d = np.hypot(xx, yy)
    # Robust local background and noise estimate in a companion annulus.
    annulus = patch[(d >= 7 * unit) & (d < 10 * unit)]
    base = np.median(annulus, axis=0)
    noise = np.median(np.abs(annulus - base), axis=0) * 1.4826
    excess = patch - base
    inner = excess[d <= 2 * unit].mean(axis=0)
    if inner[0] < max(14, 2.85 * noise[0], 0.85 * inner.max()) or inner[1] < min(
        6, 0.16 * inner[0]
    ):
        return None
    # Reject elongated knots and off-center peaks using second moments.
    iy, ix = np.nonzero(d <= 4 * unit)
    v = np.maximum(
        0, field[iy + y - cut, ix + x - cut].astype(float) - bg - 0.12 * contrast
    )
    if not v.sum():
        return None
    mx, my = np.average([ix - cut, iy - cut], weights=v, axis=1)
    if np.hypot(mx, my) > 0.9 * unit:
        return None
    a, b = (ix - cut - mx), (iy - cut - my)
    m1, m2, m3 = np.average([a * a, b * b, a * b], weights=v, axis=1)
    e = np.hypot(m1 - m2, 2 * m3) / (m1 + m2 + 0.01)
    if e > 0.40 or m1 + m2 < 0.8:
        return None
    aperture = excess[d <= 5 * unit]
    flux = aperture.sum(axis=0).mean()
    if flux < 100:
        return None
    color = np.maximum(0, aperture.mean(axis=0) + 0.35 * inner)
    if color[0] < 0.91 * color[1] and color[2] < 0.78 * color[1]:
        return None
    return (x + mx, y + my, flux, *(color / color.max()), s, contrast, e)


sources = []
for x, y, s in centers:
    t = measure(x, y, s)
    if t is not None:
        sources.append(t)
sources = np.array(sources)
print("before dedup", len(sources))
# Remove secondary detections at diffraction spikes and the processed PSF rings.
keep = np.ones(len(sources), dtype=bool)
x, y, flux, r, g, b, s, contrast, e = sources.T
for i in np.argsort(-flux):
    if not keep[i]:
        continue
    dx, dy = np.abs(x - x[i]), np.abs(y - y[i])
    dist = np.hypot(dx, dy)
    k = np.maximum(2, s[i])
    keep[
        (dist < 4 * k)
        | ((np.abs(dx - dy) < 0.5 * k + 3) & (dist < 18 * k) & (flux < flux[i] * 0.2))
    ] = False
    keep[i] = True
sources = sources[keep]
print("after dedup", len(sources))
sources = sources[np.argsort(-sources[:, 2])]
x, y, f, r, g, b, s, c, e = sources.T
# Reduce the red cast of the narrowband composite with fixed color gains.
colors = np.column_stack([r, g, b]) * [1.0, 1.09, 1.53]
colors = 0.22 + 0.78 * colors / colors.max(axis=1, keepdims=True)
br = np.log(f / 50.0) / np.log(f.max() / 50.0)
records = np.column_stack([(x + 0.5) / nx, (y + 0.5) / ny, br, colors]).astype("<f4")
assert records.shape[1] == 6 and (records >= 0).all() and (records <= 1).all()
target = M.parent / "public" / "stars.bin"
target.parent.mkdir(exist_ok=True)
records.tofile(target)
print(f"{len(records)} sources written to {target}")
print("Brightness percentiles (0, 10, 25, 50, 75, 90, 95, 99, 100)")
print(np.quantile(br, [0, 0.1, 0.25, 0.5, 0.75, 0.9, 0.95, 0.99, 1]).round(3))
print("Brightness histogram by tenths")
print(np.histogram(br, np.linspace(0, 1, 11))[0])
