"""Models the Ranger, the Endurance and the debris in Blender and packs them into src/assets/world/models.bin.

    pip install bpy numpy          (Blender 5 as a Python module)
    python tools/build_models.py src/assets/world/models.bin [preview.png]

Everything is modelled in game axes: -Z is forward, +Y is up. Ambient occlusion is ray traced into the vertices,
so contact shadows cost nothing at run time. The layout is read by src/game/models.ts.
"""
import gzip
import json
import math
import random
import struct
import sys

import bpy  # must load first: it provides bmesh and mathutils
import bmesh
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

HULL, DARK, GLASS, METAL, FOIL, SOLAR, LIGHT = range(7)
MATERIAL_NAMES = ["hull", "dark", "glass", "metal", "foil", "solar", "light"]
random.seed(7)


class Model:
    """A growing mesh with a material per face."""

    def __init__(self):
        self.bm = bmesh.new()

    def _absorb(self, part, material, matrix):
        for f in part.faces:
            if material is not None:
                f.material_index = material
        part.transform(matrix)
        if matrix.determinant() < 0:
            bmesh.ops.reverse_faces(part, faces=part.faces[:])
        mesh = bpy.data.meshes.new("part")
        part.to_mesh(mesh)
        part.free()
        self.bm.from_mesh(mesh)
        bpy.data.meshes.remove(mesh)

    def box(self, size, at, material, bevel=0.004, rot=(0, 0, 0), taper=1.0, segments=1):
        b = bmesh.new()
        bmesh.ops.create_cube(b, size=1)
        for v in b.verts:
            if v.co.y > 0:
                v.co.x *= taper
                v.co.z *= taper
            v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
        if bevel:
            bmesh.ops.bevel(b, geom=b.edges[:], offset=min(bevel, min(size) * 0.3), segments=segments, affect="EDGES")
        self._absorb(b, material, place(at, rot))

    def lathe(self, profile, at, material, rot=(0, 0, 0), steps=16, inner=None):
        """Revolve (radius, height) pairs about local Y. Faces after index `inner` get the DARK material."""
        b = bmesh.new()
        rings = [[b.verts.new((r * math.cos(2 * math.pi * i / steps), y, r * math.sin(2 * math.pi * i / steps))) for i in range(steps)] for r, y in profile]
        for k in range(len(rings) - 1):
            for i in range(steps):
                j = (i + 1) % steps
                f = b.faces.new((rings[k][i], rings[k + 1][i], rings[k + 1][j], rings[k][j]))
                f.material_index = DARK if inner is not None and k >= inner else material
        for ring, flip in ((rings[0], False), (rings[-1], True)):
            f = b.faces.new(ring[::-1] if flip else ring)
            f.material_index = DARK if inner is not None and flip else material
        self._absorb(b, None, place(at, rot))

    def tube(self, a, b, radius, material, steps=6):
        a, b = Vector(a), Vector(b)
        d = b - a
        self.lathe([(radius, 0), (radius, d.length)], a, material, Vector((0, 1, 0)).rotation_difference(d).to_matrix().to_4x4(), steps)

    def panels(self, faces, thickness, depth, chance=1.0):
        """Recess the seams between panels."""
        faces = [f for f in faces if f.is_valid and f.calc_area() > thickness * thickness * 14 and random.random() < chance]
        if faces:
            bmesh.ops.inset_individual(self.bm, faces=faces, thickness=thickness, depth=depth, use_even_offset=True)


def place(at, rot):
    r = rot if isinstance(rot, Matrix) else (
        Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X") @ Matrix.Rotation(rot[2], 4, "Z"))
    return Matrix.Translation(Vector(at)) @ r


# ---------------------------------------------------------------- Ranger
def ranger():
    m = Model()
    # z, flat top half-width, top y, shoulder x, shoulder y, half span, chine y, chine edge, belly half-width, belly y
    S = [
        (-0.66, 0.030, 0.010, 0.060, 0.004, 0.088, -0.006, 0.007, 0.055, -0.022),
        (-0.53, 0.052, 0.050, 0.112, 0.034, 0.180, 0.002, 0.011, 0.100, -0.040),
        (-0.37, 0.064, 0.100, 0.142, 0.064, 0.250, 0.006, 0.013, 0.135, -0.052),
        (-0.24, 0.076, 0.114, 0.160, 0.074, 0.305, 0.008, 0.015, 0.155, -0.057),
        (-0.08, 0.086, 0.118, 0.176, 0.078, 0.400, 0.008, 0.017, 0.175, -0.060),
        (0.06, 0.092, 0.117, 0.190, 0.080, 0.515, 0.007, 0.019, 0.195, -0.061),
        (0.17, 0.096, 0.112, 0.204, 0.078, 0.580, 0.005, 0.020, 0.205, -0.060),
        (0.29, 0.098, 0.102, 0.210, 0.072, 0.560, 0.003, 0.020, 0.205, -0.055),
        (0.36, 0.092, 0.088, 0.205, 0.060, 0.300, 0.001, 0.018, 0.195, -0.046),
    ]
    rings = []
    for z, tw, ty, sx, sy, w, cy, ce, bw, by in S:
        half = [(tw, ty), (sx, sy), ((sx + w) / 2, (sy + cy) / 2 + 0.004), (w, cy), (w, cy - ce), ((bw + w) / 2, (by + cy - ce) / 2 - 0.003), (bw, by)]
        ring = [m.bm.verts.new((x, y, z)) for x, y in half] + [m.bm.verts.new((-x, y, z)) for x, y in reversed(half)]
        rings.append(ring)
    n = len(rings[0])
    upper, windows = [], []
    for k in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            f = m.bm.faces.new((rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]))
            belly = 4 <= i <= 8
            edge = i in (3, 9)
            f.material_index = DARK if belly or edge else HULL
            if k == 1 and i in (0, 12, 13):
                windows.append(f)
            elif not edge:
                upper.append(f)
    m.bm.faces.new(rings[0][::-1]).material_index = DARK
    m.bm.faces.new(rings[-1]).material_index = DARK
    m.bm.normal_update()
    # Hull plating: split the big facets, then recess every seam.
    cut = bmesh.ops.subdivide_edges(m.bm, edges=list({e for f in upper for e in f.edges if e.calc_length() > 0.09}), cuts=1, use_grid_fill=True)
    del cut
    glass_verts = {v for f in windows if f.is_valid for v in f.verts}
    plating = [f for f in m.bm.faces if f.material_index in (HULL, DARK) and not all(v in glass_verts for v in f.verts) and len(f.verts) <= 5]
    glazing = [f for f in m.bm.faces if all(v in glass_verts for v in f.verts) and len(f.verts) >= 4 and f.calc_center_median().z < -0.37]
    if glazing:
        r = bmesh.ops.inset_individual(m.bm, faces=glazing, thickness=0.006, depth=-0.003)
        del r
        for f in glazing:
            f.material_index = GLASS
    m.panels([f for f in plating if f.is_valid and f not in glazing], 0.0022, -0.0022)

    # Canopy frame, dorsal spine and avionics hump.
    m.box((0.150, 0.026, 0.30), (0, 0.122, 0.055), HULL, 0.008, (0.02, 0, 0), 0.86)
    m.box((0.070, 0.018, 0.24), (0, 0.142, 0.06), DARK, 0.005, taper=0.8)
    for z in (-0.03, 0.03, 0.09, 0.15):
        m.box((0.052, 0.006, 0.030), (0, 0.153, z), METAL, 0.002)
    # Docking hatch on the spine.
    m.lathe([(0.030, 0), (0.030, 0.012), (0.023, 0.014), (0.022, 0.008)], (0, 0.118, -0.155), METAL, steps=20, inner=2)

    for s in (-1, 1):
        # Engine nacelles, with ribbed radiators outboard.
        m.box((0.085, 0.062, 0.33), (0.215 * s, 0.070, 0.175), HULL, 0.013, (0, 0.03 * s, -0.10 * s), 0.8, 2)
        m.box((0.060, 0.040, 0.020), (0.218 * s, 0.071, 0.345), DARK, 0.006)
        m.lathe([(0.018, 0), (0.024, 0.030), (0.021, 0.030), (0.012, 0.004)], (0.218 * s, 0.071, 0.350), METAL, (math.pi / 2, 0, 0), 14, 2)
        m.box((0.050, 0.008, 0.060), (0.213 * s, 0.103, 0.060), DARK, 0.003, (0.06, 0, -0.1 * s))
        for i in range(9):
            m.box((0.150, 0.0060, 0.0085), (0.365 * s, 0.0625, 0.085 + i * 0.0195), DARK, 0, (0, -0.02 * s, -0.17 * s))
        m.box((0.170, 0.010, 0.190), (0.365 * s, 0.0555, 0.163), METAL, 0.002, (0, 0, -0.17 * s))
        # Wing-tip reaction control blocks: the engine draws its puffs and lights here.
        m.box((0.040, 0.038, 0.095), (0.548 * s, 0.000, 0.215), HULL, 0.008, taper=0.8)
        for dz in (-0.022, 0.022):
            m.lathe([(0.0055, 0), (0.0085, 0.009), (0.007, 0.009), (0.003, 0.002)], (0.566 * s, 0.002, 0.215 + dz), METAL, (0, 0, -math.pi / 2 * s), 8, 2)
        # Belly landing-gear bays and a pair of whip aerials.
        m.box((0.090, 0.010, 0.150), (0.165 * s, -0.063, 0.110), HULL, 0.004)
        m.tube((0.085 * s, 0.128, 0.215), (0.125 * s, 0.205, 0.260), 0.0016, METAL, 5)
        m.box((0.030, 0.014, 0.060), (0.120 * s, 0.112, -0.050), DARK, 0.004, (0, 0, -0.35 * s))
        # Conduits running aft along the spine.
        m.tube((0.052 * s, 0.128, -0.060), (0.058 * s, 0.122, 0.300), 0.0045, METAL)
        m.tube((0.064 * s, 0.124, -0.020), (0.070 * s, 0.116, 0.300), 0.0030, FOIL)

    # Aft bulkhead and the four main engines.
    m.box((0.440, 0.098, 0.050), (0, 0.004, 0.362), DARK, 0.010)
    m.box((0.400, 0.014, 0.060), (0, 0.058, 0.368), HULL, 0.004)
    m.box((0.400, 0.010, 0.056), (0, -0.046, 0.368), METAL, 0.003)
    for x in (-0.16, -0.055, 0.055, 0.16):
        m.lathe([(0.026, 0), (0.031, 0.010), (0.031, 0.022), (0.024, 0.026), (0.029, 0.045), (0.038, 0.072), (0.042, 0.088),
                 (0.0385, 0.088), (0.033, 0.066), (0.020, 0.032), (0.010, 0.026)], (x, 0, 0.378), METAL, (math.pi / 2, 0, 0), 20, 7)
        m.lathe([(0.0345, 0), (0.0345, 0.006)], (x, 0, 0.386), FOIL, (math.pi / 2, 0, 0), 20)
    for x in (-0.1075, 0, 0.1075):
        m.box((0.030, 0.050, 0.022), (x, 0, 0.392), DARK, 0.004)
        m.tube((x - 0.008, 0.020, 0.400), (x - 0.008, -0.034, 0.398), 0.0035, FOIL)
        m.tube((x + 0.008, 0.020, 0.400), (x + 0.008, -0.034, 0.398), 0.0025, METAL)
    # Small surface clutter: access boxes, vents, sensor domes.
    for _ in range(26):
        s = random.choice((-1, 1))
        z = random.uniform(-0.20, 0.30)
        x = random.uniform(0.10, 0.165)
        m.box((random.uniform(0.008, 0.024), 0.008, random.uniform(0.008, 0.035)), (x * s, 0.117 - (x - 0.09) * 0.42 + 0.002, z), random.choice((DARK, METAL, HULL)), 0.0015, (0, 0, -0.38 * s))
    return m


# ---------------------------------------------------------------- Endurance
def module(kind):
    """One of the ring's twelve modules. X runs along the ring, Z points outward. kind: 0 habitat, 1 engine, 2 cargo."""
    m = Model()
    m.box((0.350, 0.205, 0.235), (0, 0, 0), FOIL if kind == 2 else HULL, 0.034)
    m.bm.normal_update()
    big = [f for f in m.bm.faces if f.calc_area() > 0.02]
    bmesh.ops.subdivide_edges(m.bm, edges=list({e for f in big for e in f.edges}), cuts=2, use_grid_fill=True)
    m.panels(m.bm.faces[:], 0.003, -0.003)
    for s in (-1, 1):
        m.box((0.022, 0.222, 0.252), (0.120 * s, 0, 0), DARK, 0.030)
        m.box((0.016, 0.150, 0.180), (0.182 * s, 0, 0), METAL, 0.024)
        m.lathe([(0.066, 0), (0.066, 0.045), (0.054, 0.052)], (0.185 * s, 0, 0), DARK, (0, 0, -math.pi / 2 * s), 14)
        for y in (-0.07, 0.07):
            m.tube((-0.17, y * 1.45, 0.092 * s), (0.17, y * 1.45, 0.092 * s), 0.0045, METAL, 5)
    if kind == 0:
        for x in (-0.060, 0, 0.060):
            for y in (-0.030, 0.030):
                m.box((0.024, 0.016, 0.006), (x, y, 0.119), LIGHT, 0.002)
        m.box((0.180, 0.020, 0.130), (0, 0.108, 0), DARK, 0.006)
        m.lathe([(0.042, 0), (0.042, 0.016), (0.030, 0.026), (0.004, 0.030)], (0.040, 0.116, 0), METAL, steps=16)
        m.lathe([(0.004, 0), (0.030, 0.012), (0.034, 0.018), (0.030, 0.016)], (-0.052, 0.116, 0.02), HULL, (0.5, 0, 0), 14)
    elif kind == 1:
        for x in (-0.060, 0.060):
            m.lathe([(0.026, 0), (0.030, 0.020), (0.024, 0.026), (0.046, 0.082), (0.042, 0.082), (0.018, 0.028)], (x, -0.100, 0), METAL, (math.pi, 0, 0), 16, 4)
        for i in range(7):
            m.box((0.200, 0.026, 0.006), (0, 0.112, -0.075 + i * 0.025), DARK, 0)
        m.box((0.080, 0.040, 0.030), (0, 0, 0.126), DARK, 0.008)
        m.lathe([(0.030, 0), (0.030, 0.030), (0.012, 0.044)], (0.105, 0.040, 0.112), FOIL, (math.pi / 2, 0, 0), 12)
        m.lathe([(0.030, 0), (0.030, 0.030), (0.012, 0.044)], (-0.105, 0.040, 0.112), FOIL, (math.pi / 2, 0, 0), 12)
    else:
        for x in (-0.055, 0.055):
            m.box((0.095, 0.150, 0.020), (x, 0, 0.122), HULL, 0.008)
            m.box((0.010, 0.120, 0.010), (x, 0, 0.135), METAL, 0.002)
        m.tube((0, 0.10, 0), (0, 0.170, 0), 0.007, METAL)
        m.box((0.430, 0.007, 0.150), (0, 0.176, 0), DARK, 0)
        for i in range(8):
            for z in (-0.036, 0.036):
                m.box((0.048, 0.004, 0.066), (-0.1855 + i * 0.053, 0.181, z), SOLAR, 0)
    for _ in range(12):
        m.box((random.uniform(0.010, 0.035), 0.010, random.uniform(0.010, 0.030)),
              (random.uniform(-0.095, 0.095), random.choice((-1, 1)) * 0.104, random.uniform(-0.075, 0.075)), random.choice((DARK, METAL, HULL)), 0.002)
    return m


def hub():
    m = Model()
    m.lathe([(0.070, -0.200), (0.110, -0.185), (0.150, -0.150), (0.160, -0.110), (0.160, 0.110), (0.150, 0.150), (0.105, 0.185), (0.075, 0.200)], (0, 0, 0), HULL, steps=24)
    for y in (-0.09, 0, 0.09):
        m.lathe([(0.168, -0.009), (0.168, 0.009)], (0, y, 0), DARK, steps=24)
    for s in (-1, 1):
        m.lathe([(0.064, 0), (0.064, 0.050), (0.080, 0.056), (0.080, 0.072), (0.060, 0.074), (0.056, 0.040)], (0, 0.195 * s, 0), METAL, (0 if s > 0 else math.pi, 0, 0), 24, 4)
    for i in range(16):
        a = i / 16 * 2 * math.pi
        m.box((0.030, 0.050, 0.010), (math.cos(a) * 0.164, 0.045 if i % 2 else -0.045, math.sin(a) * 0.164), random.choice((DARK, METAL, HULL, FOIL)), 0.003, (0, -a + math.pi / 2, 0))
    # Pressurised spokes to the ring, each with a truss alongside.
    for i in range(4):
        a = i / 4 * 2 * math.pi + math.pi / 12
        d = Vector((math.cos(a), 0, math.sin(a)))
        t = Vector((-d.z, 0, d.x))
        m.tube(d * 0.15, d * 0.80, 0.030, HULL, 12)
        for r in (0.26, 0.42, 0.58, 0.74):
            m.tube(d * (r - 0.011), d * (r + 0.011), 0.037, DARK, 12)
        for o in (-0.052, 0.052):
            m.tube(d * 0.15 + t * o, d * 0.80 + t * o, 0.0042, METAL, 5)
            for k in range(8):
                r = 0.18 + k * 0.076
                m.tube(d * r + t * o, d * (r + 0.038), 0.0022, METAL, 4)
                m.tube(d * (r + 0.038), d * (r + 0.076) + t * o, 0.0022, METAL, 4)
    # Two landers riding at the hub's outer ports.
    for s in (-1, 1):
        m.box((0.130, 0.070, 0.090), (0.205 * s, 0.100, -0.075), HULL, 0.016, (0, 0.4 * s, 0), 0.78)
        m.box((0.060, 0.018, 0.050), (0.215 * s, 0.140, -0.075), GLASS, 0.005, (0, 0.4 * s, 0), 0.7)
    return m


# ---------------------------------------------------------------- Debris
def rock():
    m = Model()
    bmesh.ops.create_icosphere(m.bm, subdivisions=4, radius=1)
    pits = [(Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(0, 1))).normalized(), random.uniform(0.12, 0.42)) for _ in range(15)]
    for v in m.bm.verts:
        d = v.co.normalized()
        r = 1 + 0.42 * noise.fractal(d * 0.95 + Vector((3, 1, 7)), 1.0, 2.0, 3) + 0.10 * noise.fractal(d * 4.0, 0.9, 2.1, 4)
        for c, size in pits:
            k = d.angle(c) / size
            if k < 1.35:
                r += size * (0.36 * (k * k - 1) if k < 1 else 0.10 * (1.35 - k) / 0.35 * min(1, (k - 1) * 8))
        v.co = d * r * 0.3
        v.co.y *= 0.82
    for f in m.bm.faces:
        f.smooth = True
    return m


# ---------------------------------------------------------------- export
def finish(name, model, smooth_angle=34):
    bmesh.ops.triangulate(model.bm, faces=model.bm.faces[:])
    mesh = bpy.data.meshes.new(name)
    model.bm.to_mesh(mesh)
    model.bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for mat in MATERIALS:
        mesh.materials.append(mat)
    mesh.shade_smooth()
    if name != "rock":
        mesh.set_sharp_from_angle(angle=math.radians(smooth_angle))

    normals = np.array([c.vector[:] for c in mesh.corner_normals], np.float32)
    co = np.array([v.co[:] for v in mesh.vertices], np.float32)
    tree = BVHTree.FromPolygons([tuple(c) for c in co], [tuple(p.vertices) for p in mesh.polygons])
    reach = float(np.ptp(co, axis=0).max()) * 0.22
    rng = np.random.default_rng(1)
    dirs = rng.normal(size=(72, 3))
    dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)

    corners, order, ao_cache = {}, [], {}
    tris = []
    for p in mesh.polygons:
        key_tri = []
        for li in p.loop_indices:
            vi = mesh.loops[li].vertex_index
            nq = tuple(np.round(normals[li] * 127).astype(int))
            c = co[vi]
            key = (vi, nq)
            if key not in corners:
                if (vi, nq) not in ao_cache:
                    nv = normals[li]
                    lit = total = 0.0
                    origin = Vector(c + nv * reach * 0.01)
                    for w in dirs + nv * 1.001:
                        w = Vector(w).normalized()
                        total += 1
                        hit = tree.ray_cast(origin, w, reach)
                        lit += 1 if hit[0] is None else (hit[3] / reach) ** 1.5 * 0.7
                    ao_cache[(vi, nq)] = lit / total
                corners[key] = len(order)
                order.append((c, nq, ao_cache[(vi, nq)]))
            key_tri.append(corners[key])
        tris.append((p.material_index, key_tri))
    col = mesh.color_attributes.new("ao", "FLOAT_COLOR", "CORNER")
    k = 0
    for _, t in tris:
        for i in t:
            a = order[i][2]
            col.data[k].color = (a, a, a, 1)
            k += 1

    tris.sort(key=lambda t: t[0])
    groups, index = [], []
    for mat, t in tris:
        if not groups or groups[-1]["material"] != MATERIAL_NAMES[mat]:
            groups.append({"material": MATERIAL_NAMES[mat], "start": len(index), "count": 0})
        groups[-1]["count"] += 3
        index += t
    assert len(order) < 65536, name
    pos = np.array([o[0] for o in order], np.float32)
    lo = pos.min(0)
    size = float(np.ptp(pos, axis=0).max())
    # Separate streams, 13-bit positions and delta-coded indices: the same mesh, but it gzips to a third.
    p = np.round((pos - lo) / size * 8191).astype("<u2")
    ao = np.round(np.clip(np.array([o[2] for o in order]), 0, 1) * 255).astype("u1")
    n = np.array([o[1] for o in order], "i1")
    deltas = np.diff(np.array(index, np.int32), prepend=0).astype("<i2")
    blob = deltas.tobytes() + p.T.tobytes() + n.T.tobytes() + ao.tobytes()
    blob += b"\0" * (-len(blob) % 4)
    print(f"{name}: {len(order)} vertices, {len(index) // 3} triangles")
    return obj, {"name": name, "vertices": len(order), "indices": len(index), "min": [round(float(x), 6) for x in lo], "size": round(size, 6), "groups": groups}, blob


def material(name, color, metallic, roughness, emission=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    b = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = roughness
    if emission:
        b.inputs["Emission Color"].default_value = (*color, 1)
        b.inputs["Emission Strength"].default_value = emission
    attr = nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "ao"
    mul = nodes.new("ShaderNodeVectorMath")
    mul.operation = "MULTIPLY"
    mul.inputs[1].default_value = color
    links.new(attr.outputs["Color"], mul.inputs[0])
    links.new(mul.outputs[0], b.inputs["Base Color"])
    return mat


bpy.ops.wm.read_factory_settings(use_empty=True)
MATERIALS = [
    material("hull", (0.62, 0.61, 0.58), 0.1, 0.55), material("dark", (0.05, 0.055, 0.065), 0.4, 0.5),
    material("glass", (0.01, 0.015, 0.02), 0.2, 0.06), material("metal", (0.38, 0.37, 0.36), 0.95, 0.35),
    material("foil", (0.62, 0.42, 0.20), 0.9, 0.38), material("solar", (0.02, 0.05, 0.12), 0.6, 0.2),
    material("light", (1.0, 0.82, 0.55), 0, 0.5, 3),
]
parts = [finish("ranger", ranger()), finish("habitat", module(0)), finish("engine", module(1)),
         finish("cargo", module(2)), finish("hub", hub()), finish("rock", rock())]
header = json.dumps([p[1] for p in parts], separators=(",", ":")).encode()
header += b" " * (-(len(header) + 4) % 4)
data = struct.pack("<I", len(header)) + header + b"".join(p[2] for p in parts)
with open(sys.argv[1], "wb") as f:
    f.write(gzip.compress(data, 9, mtime=0))
    print("bytes", len(data), "->", f.tell())

if len(sys.argv) > 2:
    objs = {p[1]["name"]: p[0] for p in parts}
    scene = bpy.context.scene
    objs["ranger"].location = (0, 0, 0)
    objs["rock"].location = (1.1, 0.1, -0.2)
    for name, x in (("habitat", -0.9), ("engine", -0.45), ("cargo", 0.0)):
        objs[name].location = (x, 0, -1.2)
    objs["hub"].location = (0.8, 0, -1.6)
    for loc, energy, color in (((-3, 3, 3), 160, (1, 0.8, 0.6)), ((3, 2.5, 2), 70, (0.6, 0.75, 1))):
        light = bpy.data.lights.new("l", "AREA")
        light.energy, light.color, light.size = energy, color, 1.5
        o = bpy.data.objects.new("l", light)
        o.matrix_world = Matrix.Translation(loc) @ (Vector(loc)).to_track_quat("Z", "Y").to_matrix().to_4x4()
        scene.collection.objects.link(o)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    eye = Vector((0.75, 0.95, 1.65))
    cam.matrix_world = Matrix.Translation(eye) @ (eye - Vector((0.05, 0, -0.35))).to_track_quat("Z", "Y").to_matrix().to_4x4()
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = False
    scene.render.resolution_x, scene.render.resolution_y = 1280, 800
    scene.render.filepath = sys.argv[2]
    bpy.ops.render.render(write_still=True)
