"""Offline visual features for authorized cover images.

Traditional color statistics only: HSV mean, dominant quantized colors,
histogram and brightness zones. No machine learning, no network access.
Features are invalidated by artworkId + sha256 + algorithmVersion.
"""
import hashlib
import math
from colorsys import rgb_to_hsv
from io import BytesIO

from PIL import Image

VERSION = "hsv-v1"
HIST_SHAPE = (12, 3, 3)  # hue, saturation, value buckets
GRID = (3, 3)  # brightness zones
SAMPLE = 64  # longest edge used for analysis

try:
    _RESAMPLE = Image.Resampling.BILINEAR
except AttributeError:  # Pillow < 9.1
    _RESAMPLE = Image.BILINEAR


def digest(buf):
    return hashlib.sha256(buf).hexdigest()


def _circular_mean(values):
    """Mean of values on the unit circle, result in [0, 1)."""
    angles = [v * 2 * math.pi for v in values]
    x = sum(math.cos(a) for a in angles) / len(angles)
    y = sum(math.sin(a) for a in angles) / len(angles)
    return math.atan2(y, x) / (2 * math.pi) % 1.0


def extract(buf, sha256=None, version=VERSION):
    """Deterministic HSV color features from PNG/JPEG/WebP bytes."""
    if sha256 is not None and digest(buf) != sha256:
        raise ValueError("feature image checksum mismatch")
    with Image.open(BytesIO(buf)) as opened:
        im = opened.convert("RGB")
        if max(im.size) > SAMPLE:
            im = im.resize((SAMPLE, SAMPLE), _RESAMPLE)
        w, h = im.size
        raw = im.tobytes()
        px = [(raw[i], raw[i + 1], raw[i + 2]) for i in range(0, len(raw), 3)]
    total = len(px)
    counts = [0] * (HIST_SHAPE[0] * HIST_SHAPE[1] * HIST_SHAPE[2])
    hues, sats, vals = [], [], []
    quant = {}
    for r, g, b in px:
        hue, sat, val = rgb_to_hsv(r / 255, g / 255, b / 255)
        hues.append(hue)
        sats.append(sat)
        vals.append(val)
        hi = min(int(hue * HIST_SHAPE[0]), HIST_SHAPE[0] - 1)
        si = min(int(sat * HIST_SHAPE[1]), HIST_SHAPE[1] - 1)
        vi = min(int(val * HIST_SHAPE[2]), HIST_SHAPE[2] - 1)
        counts[(hi * HIST_SHAPE[1] + si) * HIST_SHAPE[2] + vi] += 1
        key = ((r >> 4) << 4, (g >> 4) << 4, (b >> 4) << 4)
        quant[key] = quant.get(key, 0) + 1
    dominant = [{"hex": "#%02x%02x%02x" % key, "fraction": round(n / total, 4)}
                for key, n in sorted(quant.items(), key=lambda kv: -kv[1])[:5]]
    zones = []
    if w >= GRID[0] and h >= GRID[1]:
        for row in range(GRID[0]):
            for col in range(GRID[1]):
                zone = [vals[i * w + j]
                        for i in range(row * h // GRID[0], (row + 1) * h // GRID[0])
                        for j in range(col * w // GRID[1], (col + 1) * w // GRID[1])]
                zones.append(round(sum(zone) / len(zone), 4))
    return dict(algorithmVersion=version, sha256=digest(buf),
                avg=dict(h=round(_circular_mean(hues), 4),
                         s=round(sum(sats) / total, 4),
                         v=round(sum(vals) / total, 4)),
                dominant=dominant,
                histogram=dict(bins=list(HIST_SHAPE), counts=counts),
                zones=dict(rows=GRID[0], cols=GRID[1], values=zones))


def features_for_catalog(seeds, rights, data):
    """Extract features for every seed cover whose rights allow processing.
    Checksum failures abort loudly instead of storing wrong features."""
    rows, skipped = [], []
    for item in seeds:
        ref = item.get("cover")
        if not ref:
            skipped.append(dict(id=item["id"], reason="no cover"))
            continue
        a = rights[ref]
        if not a.get("process"):
            skipped.append(dict(id=item["id"], reason="process not allowed"))
            continue
        buf = (data / "covers" / a["file"]).read_bytes()
        feat = extract(buf, sha256=a["sha256"])
        rows.append(dict(id="feat-" + ref, artworkId="cover-" + ref,
                         file="covers/" + a["file"], **feat))
    return dict(version=VERSION, count=len(rows), features=rows, skipped=skipped)


def hue_distance(a, b):
    """Circular distance between two hues in [0, 1)."""
    d = (a - b) % 1.0
    return min(d, 1 - d)


def color_distance(feature, h, s, v):
    avg = feature["avg"]
    return math.sqrt(hue_distance(avg["h"], h) ** 2
                     + (avg["s"] - s) ** 2 + (avg["v"] - v) ** 2)


def color_search(features, hsv, k=5):
    """Rank features by HSV distance to a query (h, s, v each in 0..1)."""
    if not 1 <= k <= len(features):
        raise ValueError("k out of range")
    ranked = sorted(features, key=lambda f: color_distance(f, *hsv))
    return [(f["id"], round(color_distance(f, *hsv), 4)) for f in ranked[:k]]


def gradient_sort(features, key="h"):
    """Sort features by average hue for a color gradient strip."""
    return sorted(features, key=lambda f: f["avg"][key])
