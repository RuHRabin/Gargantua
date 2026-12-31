"""Bakes the sky and planet maps in src/assets/world.

    python tools/bake_maps.py <folder with source maps> src/assets/world

Sources: solarsystemscope.com/textures (CC BY 4.0), based on NASA data. Needs numpy, scipy and pillow.
"""
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as nd

SRC, OUT = sys.argv[1], sys.argv[2]
Image.MAX_IMAGE_PIXELS = None


def load(name, size):
    return np.asarray(Image.open(os.path.join(SRC, name)).convert("RGB").resize(size, Image.LANCZOS), np.float32) / 255


def save(rgb, name, quality):
    path = os.path.join(OUT, name)
    Image.fromarray((np.clip(rgb, 0, 1) * 255 + 0.5).astype("uint8")).save(path, quality=quality, method=6)
    print(name, os.path.getsize(path))


def blur(a, s):
    return np.stack([nd.gaussian_filter(a[..., c], s, mode=("nearest", "wrap")) for c in range(3)], -1)


def lum(a):
    return a.mean(-1, keepdims=True)


# --- Milky Way: unresolved starlight and dust only; the shader draws the individual stars, sharp at any size.
sky = load("8k_stars_milky_way.jpg", (4096, 2048))
sky = np.stack([nd.grey_opening(np.minimum(sky[..., c], 0.45), size=(5, 5), mode="wrap") for c in range(3)], -1)
sky = sky.reshape(1024, 2, 2048, 2, 3).mean((1, 3))
fine, mid, wide = blur(sky, 1.2), blur(sky, 7), blur(sky, 26)
bright = np.clip(lum(mid) / 0.05, 0, 1)
sky = fine * bright + (0.35 * mid + 0.65 * wide) * (1 - bright)
sky /= np.percentile(sky, 99.9)
l = lum(sky)
sky = l * 0.45 + sky * 0.55
sky = sky * (np.array([1.1, 1.0, 0.94]) + np.array([0.2, 0.03, -0.18]) * np.clip(l * 1.5, 0, 1))  # older, warmer stars at the core
sky = np.clip(sky / 1.2, 0, 1) ** 0.6 + np.random.default_rng(3).normal(0, 0.003, sky.shape)
save(sky, "milkyway.webp", 74)

# --- Planets
SIZE = (1024, 512)
clouds = lum(load("2k_earth_clouds.jpg", SIZE))
clouds[-70:] *= np.linspace(1, 0, 70)[:, None, None]  # drop Antarctica from the cloud plate
yy, xx = np.mgrid[0:512, 0:1024]


def fractal(seed, octaves=6, stretch=1.0):
    """Tileable-in-longitude fractal noise."""
    rng = np.random.default_rng(seed)
    out = np.zeros((512, 1024), np.float32)
    for o in range(octaves):
        n = 3 * 2**o
        g = rng.random((n, max(2, int(2 * n / stretch)))).astype(np.float32)
        g = np.pad(g, ((2, 2), (2, 2)), mode="wrap")
        cy = yy / 512 * n + 2
        cx = xx / 1024 * (g.shape[1] - 4) + 2
        out += nd.map_coordinates(g, [cy, cx], order=3, mode="nearest") * 0.55**o
    return ((out - out.min()) / (out.max() - out.min()))[..., None]


# Miller: one shallow ocean under a tide-locked hole, with the wave trains running round it.
sea = fractal(5)
warp = fractal(9)[..., 0] * 60
waves = np.clip(np.sin((xx + warp * 3.2) / 1024 * 2 * np.pi * 15), 0.9, 1)[..., None]
waves = (waves - 0.9) / 0.1 * np.clip(np.cos((yy[..., None] / 512 - 0.5) * np.pi) * 1.5 - 0.5, 0, 1)
ocean = np.array([0.025, 0.09, 0.14]) * (1 - sea) + np.array([0.09, 0.24, 0.29]) * sea
ocean = ocean + waves**3 * np.array([0.22, 0.3, 0.32]) * (0.4 + fractal(12) * 0.8)
c = np.clip(clouds * 1.25 - 0.08, 0, 1)
save(ocean * (1 - c) + np.array([0.88, 0.91, 0.93]) * c, "miller.webp", 74)

# Mann: water and ammonia ice, blue-grey, with frozen cloud laid over it.
ice = load("2k_eris_fictional.jpg", SIZE)
ice = (ice - 0.5) * 1.25 + 0.52
haze = np.clip(np.roll(clouds[::-1], 300, 1) * 0.8 - 0.1, 0, 1)
save(ice * np.array([0.9, 0.97, 1.05]) * (1 - haze) + np.array([0.9, 0.94, 0.97]) * haze, "mann.webp", 72)

# Edmunds: dry highlands and thin weather.
land = load("2k_makemake_fictional.jpg", SIZE)
l = lum(land)
land = l * np.array([1.12, 0.92, 0.68]) * 0.75 + land * np.array([0.9, 0.95, 0.75]) * 0.25
land = (land - 0.5) * 1.3 + 0.42
low = np.clip(0.42 - fractal(21), 0, 0.2) / 0.2
land = land * (1 - low * 0.55) + np.array([0.12, 0.17, 0.15]) * low * 0.55
c = np.clip(np.roll(clouds, 500, 1) * 1.1 - 0.2, 0, 1)
save(land * (1 - c) + np.array([0.95, 0.93, 0.9]) * c, "edmunds.webp", 74)

# --- Hull: thermal tiles seen in plan. RGB is a grey albedo; roughness is derived from it in the engine.
N = 512
rng = np.random.default_rng(8)
h = np.full((N, N), 0.80, np.float32)
for row in range(16):
    off = 32 if row % 2 else 0
    for col in range(8):
        tone = rng.normal(0, 0.022)
        ys = slice(row * 32, row * 32 + 32)
        xs = np.arange(col * 64 + off, col * 64 + off + 64) % N
        h[ys, xs] += tone
        if rng.random() < 0.07:
            h[ys, xs] -= 0.13
        h[row * 32 : row * 32 + 2, xs] = 0.5
        h[ys, xs[0]] = 0.52
grime = np.stack([nd.gaussian_filter(rng.random((N, N)), (s * 0.4, s * 2.5), mode="wrap") for s in (2, 6, 14)])
for g in grime:
    h += (g - g.mean()) / g.std() * 0.014
scratch = nd.gaussian_filter((rng.random((N, N)) > 0.9985).astype(np.float32), (0.5, 7), mode="wrap")
h -= np.clip(scratch / scratch.max(), 0, 1) * 0.12
save(np.repeat(h[..., None], 3, 2), "hull.webp", 76)
