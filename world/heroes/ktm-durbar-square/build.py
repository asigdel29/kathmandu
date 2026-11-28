"""Kathmandu Durbar Square: Hanuman Dhoka palace, Taleju, Kumari Ghar, Kasthamandap,
Maju Dega and the temples of the square.

Pure bpy, deterministic, no external assets. Blender frame: X = east, Y = north,
Z = up, metres. Origin = ground level at the anchor (27.7043 N, 85.3070 E), inside
the palace west of Nasal Chowk. The glTF export (+Y up) maps Blender +Y (north)
to -Z, the world frame, so rotationDeg stays 0.

Positions and outlines come from the OpenStreetMap features of tile x14_y17. Each
building is authored in its own frame (centre and turn read from its OSM outline)
and sits on the terrain: the script carries the tile's 12.5 m heightmap around the
anchor, puts every floor on the highest ground under its outline and runs walls
and plinths down below the lowest.

Usage:
  Blender -b -P build.py                       # build the scene only
  Blender -b -P build.py -- --out model.glb    # build and export
"""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
RAD = math.radians
DIG = 1.0            # how far walls and plinths reach below the lowest ground under them

# --------------------------------------------------------------------------
# terrain of tile x14_y17 around the anchor (12.5 m grid, metres above the anchor ground).
# Tile-local x east, z south, relative to the anchor; Blender y = -z.
# --------------------------------------------------------------------------
HM_X0, HM_Z0, HM_STEP = -190.000, -188.200, 12.5
HM = (
    (-1.21, -1.80, -1.61, -1.58, -1.73, -1.29, -0.57, -0.91, -1.18, -1.08, -1.11, -1.14, -0.80, -0.48, -0.41, -0.26, 0.49, 1.32, 2.03, 2.13, 2.07, 2.10, 2.01, 2.21, 2.65, 3.00, 3.06, 3.03, 3.07, 3.11, 3.08),
    (-1.56, -2.00, -1.94, -1.95, -2.05, -1.71, -1.40, -2.10, -2.45, -2.29, -2.34, -2.52, -1.91, -1.39, -1.24, -0.39, 0.59, 1.22, 2.02, 2.23, 2.12, 2.12, 2.19, 2.05, 2.37, 3.14, 3.20, 3.09, 3.15, 3.11, 2.95),
    (-1.85, -1.99, -1.87, -1.87, -1.97, -1.92, -1.96, -2.70, -3.01, -2.91, -2.94, -2.92, -2.35, -2.03, -1.87, -0.67, 0.51, 1.18, 1.91, 2.06, 2.02, 2.12, 2.07, 1.93, 2.27, 2.97, 3.14, 3.09, 3.13, 3.07, 3.03),
    (-2.62, -2.47, -1.87, -1.84, -1.93, -1.82, -1.99, -2.79, -2.93, -3.00, -2.94, -2.35, -1.92, -1.97, -1.93, -1.15, -0.27, 0.52, 1.22, 1.26, 1.58, 2.04, 1.51, 1.17, 1.54, 2.31, 2.98, 3.17, 3.06, 3.11, 3.65),
    (-3.68, -3.17, -2.38, -1.88, -1.84, -1.89, -2.00, -2.33, -2.10, -1.72, -1.92, -1.74, -1.98, -1.94, -1.78, -1.61, -1.11, -0.42, 0.32, 0.83, 1.40, 1.47, 0.66, 0.66, 1.34, 2.12, 2.96, 3.08, 3.14, 3.69, 3.92),
    (-4.66, -3.80, -3.02, -2.59, -1.98, -1.81, -1.63, -1.67, -1.08, -0.35, -0.53, -1.40, -1.75, -1.69, -2.16, -2.34, -1.91, -1.04, -0.05, 0.63, 0.92, 0.64, 0.07, 0.51, 1.41, 2.12, 2.92, 3.26, 3.46, 4.07, 4.20),
    (-5.29, -4.65, -3.94, -3.14, -2.62, -1.54, -0.95, -0.88, -0.35, 0.18, 0.16, -0.61, -0.81, -1.22, -2.59, -3.02, -2.60, -1.60, -0.41, 0.18, 0.09, 0.10, 0.13, 0.68, 1.50, 2.21, 2.89, 3.67, 4.15, 4.23, 4.76),
    (-5.69, -5.72, -5.32, -4.09, -2.61, -1.51, -0.83, -0.26, 0.47, 1.03, 0.79, 0.10, -0.39, -1.06, -2.03, -2.84, -2.70, -1.79, -0.87, -0.19, 0.03, 0.06, 0.63, 1.44, 2.13, 2.75, 3.04, 3.59, 4.41, 4.86, 5.02),
    (-6.29, -6.56, -6.38, -4.97, -3.32, -1.94, -0.91, -0.29, 0.64, 1.28, 1.16, 0.53, -0.34, -1.07, -1.71, -2.33, -2.11, -1.28, -0.60, 0.26, 0.62, 0.62, 1.32, 2.19, 2.86, 3.13, 3.06, 3.48, 4.42, 5.09, 5.05),
    (-7.22, -7.27, -6.79, -5.37, -3.84, -2.36, -0.89, 0.15, 0.73, 1.17, 0.75, 0.42, -0.33, -1.13, -1.87, -1.80, -1.19, -0.49, 0.27, 1.07, 1.49, 1.72, 2.43, 3.19, 3.42, 3.13, 3.06, 3.59, 4.47, 5.06, 5.06),
    (-7.86, -7.60, -6.71, -5.32, -3.81, -2.36, -0.83, 0.69, 1.15, 1.12, 0.95, 0.43, -0.34, -1.12, -1.74, -1.35, -0.49, 0.27, 1.01, 1.75, 2.46, 3.20, 3.91, 4.17, 3.77, 3.08, 2.87, 3.50, 4.36, 4.99, 5.07),
    (-7.52, -6.90, -6.15, -5.27, -3.91, -2.30, -0.88, 0.16, 0.80, 1.17, 1.02, 0.43, -0.41, -0.95, -1.09, -1.12, -0.26, 1.08, 1.82, 2.48, 3.31, 4.04, 4.32, 3.95, 3.15, 2.42, 2.27, 2.54, 3.66, 4.35, 4.91),
    (-6.81, -5.94, -4.88, -4.19, -3.22, -1.96, -0.91, -0.24, 0.61, 1.15, 1.18, 0.56, -0.34, -0.95, -0.94, -0.67, 0.18, 1.29, 2.03, 2.80, 3.52, 3.76, 3.40, 2.56, 1.85, 1.58, 1.53, 2.06, 2.88, 3.66, 4.46),
    (-5.97, -4.84, -3.36, -2.53, -1.97, -1.43, -0.85, -0.06, 0.59, 0.86, 0.86, 0.18, -0.56, -0.89, -0.69, -0.13, 0.55, 1.27, 2.00, 2.68, 2.92, 2.50, 1.74, 1.05, 0.80, 0.86, 0.78, 1.29, 2.06, 2.63, 3.31),
    (-4.73, -3.23, -1.94, -1.01, -0.85, -0.98, -0.83, -0.14, 0.17, 0.08, 0.14, -0.48, -0.97, -0.73, -0.10, 0.08, 0.41, 1.21, 1.95, 2.21, 1.89, 1.13, 0.35, 0.09, 0.13, 0.09, 0.06, 0.69, 1.22, 1.27, 1.91),
    (-3.45, -1.62, -0.22, 0.62, 0.39, -0.48, -0.90, -0.84, -0.30, 0.11, 0.09, -0.04, -0.55, -0.95, -0.61, -0.02, 0.23, 0.52, 1.23, 1.42, 1.26, 0.93, 0.18, -0.47, -0.79, -0.70, -0.18, 0.67, 1.04, 0.98, 1.66),
    (-2.44, -0.67, 0.31, 1.11, 1.06, 0.36, -0.51, -0.46, -0.21, 0.12, 0.04, -0.02, -0.12, -0.65, -1.00, -0.60, -0.20, 0.18, 0.90, 1.04, 1.00, 1.04, 0.65, -0.19, -0.71, -0.53, -0.14, 0.60, 1.32, 1.62, 1.86),
    (-1.87, -0.43, 0.19, 0.92, 1.22, 0.97, 0.55, 0.39, 0.26, 0.22, 0.25, 0.39, 0.44, 0.17, -0.60, -1.04, -0.63, 0.30, 1.03, 1.30, 1.25, 1.29, 1.50, 0.98, 0.39, 0.33, 0.26, 0.60, 1.38, 2.07, 2.23),
    (-1.56, -0.50, 0.19, 0.96, 1.11, 1.39, 1.85, 1.31, 0.81, 1.28, 1.92, 2.06, 1.58, 0.89, 0.12, -0.71, -0.63, 0.24, 0.99, 1.74, 2.02, 2.16, 2.85, 2.55, 1.61, 1.09, 1.00, 1.02, 1.30, 2.13, 2.92),
    (-0.85, -0.12, 0.01, 0.78, 1.49, 2.01, 2.17, 1.76, 2.03, 2.94, 3.59, 3.18, 2.34, 1.59, 0.80, -0.06, -0.34, 0.14, 0.95, 1.78, 2.37, 3.00, 3.81, 3.44, 2.48, 1.76, 1.17, 1.30, 1.99, 2.79, 3.17),
    (-0.05, 0.70, 1.02, 1.40, 1.94, 2.07, 2.02, 2.51, 2.93, 3.49, 4.12, 3.92, 3.15, 2.48, 1.99, 1.31, 0.72, 0.60, 1.00, 1.84, 2.52, 3.35, 4.11, 3.97, 3.30, 2.46, 1.54, 1.97, 2.82, 3.13, 3.52),
    (1.10, 1.48, 2.15, 2.22, 2.07, 2.07, 2.23, 2.86, 3.04, 3.26, 4.03, 4.21, 3.60, 3.20, 3.34, 2.80, 1.80, 1.11, 1.07, 1.72, 2.31, 3.05, 3.80, 4.17, 4.01, 3.25, 2.38, 2.67, 3.19, 3.29, 3.96),
    (2.72, 2.70, 2.18, 2.07, 2.12, 2.09, 1.99, 2.17, 2.59, 3.41, 4.00, 3.55, 3.04, 3.32, 3.94, 3.59, 2.22, 1.11, 1.06, 1.14, 1.50, 2.30, 3.04, 3.78, 4.22, 3.95, 3.22, 2.96, 3.34, 3.93, 4.14),
    (3.25, 3.00, 2.62, 2.23, 1.72, 1.39, 1.40, 1.90, 2.67, 3.36, 3.51, 3.18, 2.94, 3.27, 4.01, 4.23, 3.07, 1.54, 1.06, 0.91, 1.27, 2.14, 2.86, 3.74, 4.29, 3.96, 3.82, 3.77, 3.81, 4.07, 4.58),
    (3.42, 3.35, 3.11, 2.37, 1.40, 0.85, 1.05, 1.51, 2.34, 2.81, 2.69, 3.01, 3.10, 3.30, 4.05, 4.05, 3.34, 2.39, 1.56, 1.35, 1.61, 2.16, 2.94, 3.49, 3.86, 4.08, 4.25, 4.18, 4.22, 4.54, 4.99),
    (3.74, 3.97, 3.03, 2.27, 1.61, 1.19, 1.10, 0.98, 1.48, 1.96, 2.12, 2.86, 3.11, 3.30, 3.88, 3.38, 3.04, 3.03, 2.41, 2.24, 2.11, 2.28, 2.85, 3.00, 3.22, 3.84, 4.04, 3.95, 4.36, 4.97, 5.01),
    (4.18, 3.89, 3.01, 2.22, 2.05, 1.58, 1.15, 1.04, 1.11, 1.35, 2.06, 2.89, 3.16, 3.13, 3.23, 3.13, 3.08, 3.12, 3.02, 2.99, 2.98, 2.98, 3.09, 3.08, 3.13, 3.23, 3.19, 3.67, 4.20, 4.26, 4.79),
    (4.16, 3.82, 3.05, 2.32, 1.61, 1.26, 1.11, 1.07, 1.51, 1.91, 2.09, 2.82, 3.20, 3.08, 3.07, 3.11, 3.11, 3.09, 3.11, 3.11, 3.05, 3.13, 3.04, 3.03, 3.04, 3.02, 3.06, 3.17, 3.43, 4.04, 4.91),
    (4.20, 3.95, 3.02, 2.19, 1.75, 1.41, 1.03, 0.91, 1.60, 2.36, 2.64, 2.99, 3.14, 3.11, 3.12, 3.11, 3.13, 3.18, 3.17, 3.18, 3.01, 3.16, 3.60, 3.70, 3.62, 3.55, 3.21, 2.94, 3.33, 3.96, 4.58),
    (3.93, 3.61, 3.06, 2.48, 2.26, 1.95, 1.41, 1.29, 1.65, 2.37, 3.10, 3.18, 3.09, 3.11, 3.10, 3.13, 3.01, 2.85, 2.85, 2.86, 2.89, 3.20, 3.80, 4.07, 4.30, 4.33, 3.55, 3.03, 3.28, 3.82, 3.92),
)


def terrain(x, y):
    """Rendered ground height at Blender (x, y), bilinear like the runtime heightmap."""
    fx = (x - HM_X0) / HM_STEP
    fz = (-y - HM_Z0) / HM_STEP
    fx = min(max(fx, 0.0), len(HM[0]) - 1 - 1e-6)
    fz = min(max(fz, 0.0), len(HM) - 1 - 1e-6)
    c, r = int(fx), int(fz)
    tx, tz = fx - c, fz - r
    return ((HM[r][c] * (1 - tx) + HM[r][c + 1] * tx) * (1 - tz) +
            (HM[r + 1][c] * (1 - tx) + HM[r + 1][c + 1] * tx) * tz)


def ground_rect(cx, cy, rot, u0, v0, u1, v1, step=2.0):
    """(lowest, highest) ground over a rectangle given in a frame turned `rot` about (cx, cy)."""
    c, s = math.cos(rot), math.sin(rot)
    nu = max(1, int(math.ceil((u1 - u0) / step)))
    nv = max(1, int(math.ceil((v1 - v0) / step)))
    hs = []
    for i in range(nu + 1):
        for j in range(nv + 1):
            u = u0 + (u1 - u0) * i / nu
            v = v0 + (v1 - v0) * j / nv
            hs.append(terrain(cx + u * c - v * s, cy + u * s + v * c))
    return min(hs), max(hs)


# --------------------------------------------------------------------------
# palette and materials
# --------------------------------------------------------------------------


def _palette():
    p = os.path.join(HERE, '..', '..', 'style', 'palette.json')
    try:
        with open(p) as f:
            return json.load(f)
    except OSError:  # running outside the repository
        return {}


PAL = {
    'newari_brick': '#8b3a2a', 'old_wood': '#4a2e1c', 'tile_roof': '#6b3b2e',
    'plaster_white': '#e8e2d6', 'pastel_1': '#d9c8b4', 'pastel_2': '#c6d3dc', 'pastel_3': '#e3cfc0',
    'pastel_4': '#cdd8c3', 'rcc_grey': '#9a9790', 'tin_blue': '#3b6ea5', 'marigold': '#f2a81d',
    'saffron': '#e07a1f', 'asphalt': '#3b3b3b', 'dust': '#b89f7e',
}
PAL.update(_palette())


def srgb(h, k=1.0):
    h = h.lstrip('#')
    c = [min(1.0, k * int(h[i:i + 2], 16) / 255.0) for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1.0,)


# name: (palette key, brightness factor, metallic, roughness, double sided)
MATS = {
    'brick': ('newari_brick', 1.0, 0.0, 0.85, False),
    'brick_dark': ('newari_brick', 0.72, 0.0, 0.85, False),
    'wood': ('old_wood', 1.0, 0.0, 0.75, False),
    'wood_dark': ('old_wood', 0.6, 0.0, 0.8, False),
    'dark': ('asphalt', 0.55, 0.0, 0.7, False),
    'tile': ('tile_roof', 1.0, 0.0, 0.8, True),
    'tile_dark': ('tile_roof', 0.7, 0.0, 0.8, True),
    'copper': ('pastel_4', 0.52, 0.3, 0.55, True),
    'whitewash': ('plaster_white', 1.0, 0.0, 0.85, False),
    'stone': ('rcc_grey', 1.0, 0.0, 0.9, False),
    'stone_dark': ('rcc_grey', 0.6, 0.0, 0.9, False),
    'paving': ('dust', 1.0, 0.0, 0.95, False),
    'gilt': ('marigold', 1.0, 0.35, 0.45, False),
    'gilt_dark': ('marigold', 0.72, 0.35, 0.5, False),
    'red': ('newari_brick', 1.5, 0.0, 0.9, True),
    'cloth': ('saffron', 1.0, 0.0, 0.9, True),
    'green': ('pastel_4', 0.45, 0.0, 0.7, False),
    'statue': ('asphalt', 0.45, 0.0, 0.6, False),
}


def make_materials():
    out = {}
    for name, (key, k, metal, rough, double) in MATS.items():
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = m.node_tree.nodes.get('Principled BSDF')
        b.inputs['Base Color'].default_value = srgb(PAL[key], k)
        b.inputs['Metallic'].default_value = metal
        b.inputs['Roughness'].default_value = rough
        m.use_backface_culling = not double
        out[name] = m
    return out


# --------------------------------------------------------------------------
# geometry buckets (one bmesh per material) and the current building frame
# --------------------------------------------------------------------------

B = {}
XF = [Matrix.Identity(4)]


def bm(mat):
    if mat not in B:
        B[mat] = bmesh.new()
    return B[mat]


def frame(x=0.0, y=0.0, z=0.0, rot=0.0):
    """Set the frame every helper below draws in: origin (x, y, z), turned rot about Z."""
    XF[0] = Matrix.Translation((x, y, z)) @ Matrix.Rotation(rot, 4, 'Z')


def P(p):
    return XF[0] @ Vector(p)


def M(x=0.0, y=0.0, z=0.0, rz=0.0, sx=1.0, sy=1.0, sz=1.0):
    return XF[0] @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Diagonal((sx, sy, sz, 1.0))


def face(mat, pts):
    g = bm(mat)
    g.faces.new([g.verts.new(P(p)) for p in pts])


def box(mat, cx, cy, z0, w, d, h, rz=0.0):
    """Box w (local x) by d (local y), from z0 to z0+h, turned rz about its centre."""
    bmesh.ops.create_cube(bm(mat), size=1.0, matrix=M(cx, cy, z0 + h / 2, rz, w, d, h))


def rbox(mat, u0, v0, u1, v1, z0, z1):
    box(mat, (u0 + u1) / 2, (v0 + v1) / 2, z0, u1 - u0, v1 - v0, z1 - z0)


def cyl(mat, cx, cy, z0, r0, r1, h, segs=12, cap=True):
    bmesh.ops.create_cone(bm(mat), cap_ends=cap, cap_tris=False, segments=segs,
                          radius1=r0, radius2=r1, depth=h, matrix=M(cx, cy, z0 + h / 2))


def lathe(mat, prof, segs, cx=0.0, cy=0.0):
    """Surface of revolution of prof [(r, z), ...] bottom to top. An r of 0 closes to a point."""
    rings = []
    for (r, z) in prof:
        if r <= 1e-6:
            rings.append(None)
            continue
        rings.append([P((cx + r * math.cos(2 * math.pi * j / segs), cy + r * math.sin(2 * math.pi * j / segs), z))
                      for j in range(segs)])
    g = bm(mat)
    for i in range(len(prof) - 1):
        a, b_ = rings[i], rings[i + 1]
        for j in range(segs):
            k = (j + 1) % segs
            if b_ is None:
                vs = [a[j], a[k], P((cx, cy, prof[i + 1][1]))]
            elif a is None:
                vs = [P((cx, cy, prof[i][1])), b_[k], b_[j]]
            else:
                vs = [a[j], a[k], b_[k], b_[j]]
            g.faces.new([g.verts.new(v) for v in vs])
    if rings[-1] is not None:
        g.faces.new([g.verts.new(v) for v in rings[-1]])


def ellipsoid(mat, c, r, segs=10, rings=6):
    g = bm(mat)

    def Q(i, j):
        t = math.pi * i / rings
        p = 2 * math.pi * j / segs
        return P((c[0] + r[0] * math.sin(t) * math.cos(p), c[1] + r[1] * math.sin(t) * math.sin(p), c[2] - r[2] * math.cos(t)))

    bot = g.verts.new(Q(0, 0))
    top = g.verts.new(Q(rings, 0))
    grid = [[g.verts.new(Q(i, j)) for j in range(segs)] for i in range(1, rings)]
    for j in range(segs):
        k = (j + 1) % segs
        g.faces.new([bot, grid[0][k], grid[0][j]])
        g.faces.new([grid[-1][j], grid[-1][k], top])
    for i in range(rings - 2):
        for j in range(segs):
            k = (j + 1) % segs
            g.faces.new([grid[i][j], grid[i][k], grid[i + 1][k], grid[i + 1][j]])


def frustum(mat, cx, cy, z0, w0, d0, w1, d1, h, bottom=True):
    """Rectangular frustum (hipped roof skin): bottom w0 x d0, top w1 x d1 (0 = apex)."""
    g = bm(mat)
    lo = [g.verts.new(P((cx + sx * w0 / 2, cy + sy * d0 / 2, z0))) for (sx, sy) in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    if w1 <= 1e-6 and d1 <= 1e-6:
        apex = g.verts.new(P((cx, cy, z0 + h)))
        for i in range(4):
            g.faces.new([lo[i], lo[(i + 1) % 4], apex])
    else:
        hi = [g.verts.new(P((cx + sx * w1 / 2, cy + sy * d1 / 2, z0 + h))) for (sx, sy) in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for i in range(4):
            g.faces.new([lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]])
        g.faces.new(hi)
    if bottom:
        g.faces.new(list(reversed(lo)))


def tube(mat, pts, r, segs=5):
    g = bm(mat)
    rings = []
    for i, p in enumerate(pts):
        p = Vector(p)
        t = (Vector(pts[min(i + 1, len(pts) - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
        a = t.orthogonal().normalized()
        b_ = t.cross(a)
        rings.append([g.verts.new(P(p + r * (math.cos(2 * math.pi * k / segs) * a + math.sin(2 * math.pi * k / segs) * b_)))
                      for k in range(segs)])
    for i in range(len(rings) - 1):
        for k in range(segs):
            m = (k + 1) % segs
            g.faces.new([rings[i][k], rings[i][m], rings[i + 1][m], rings[i + 1][k]])


def prism(mat, poly, z0, z1, side=None):
    """Extrude a CCW polygon [(x, y)] from z0 to z1; side = material of the walls."""
    g = bm(mat)
    lo = [g.verts.new(P((x, y, z0))) for (x, y) in poly]
    hi = [g.verts.new(P((x, y, z1))) for (x, y) in poly]
    g.faces.new(list(reversed(lo)))
    g.faces.new(hi)
    s = bm(side or mat)
    n = len(poly)
    for i in range(n):
        j = (i + 1) % n
        s.faces.new([s.verts.new(v.co) for v in (lo[i], lo[j], hi[j], hi[i])])


def panel(mat, pts2d, fr, thick=0.08):
    """Flat panel from a 2D CCW outline (a right, b up) placed by fr = (origin, a_axis, b_axis, normal)."""
    o, a, b_, n = (Vector(x) for x in fr)
    g = bm(mat)
    front = [g.verts.new(P(o + p[0] * a + p[1] * b_ + n * thick)) for p in pts2d]
    back = [g.verts.new(P(o + p[0] * a + p[1] * b_)) for p in pts2d]
    g.faces.new(front)
    g.faces.new(list(reversed(back)))
    k = len(pts2d)
    for i in range(k):
        j = (i + 1) % k
        g.faces.new([back[i], back[j], front[j], front[i]])


def rect2(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def arch2(w, h, y0=0.0, n=8):
    r = w / 2
    pts = [(-r, y0), (r, y0)]
    for i in range(n + 1):
        a = math.pi * i / n
        pts.append((r * math.cos(a), y0 + h - r + r * math.sin(a)))
    return pts


def side_frames(u0, v0, u1, v1):
    """The four faces of a rectangle as (origin at the left end, along, normal, length), outward normals."""
    return [
        (Vector((u0, v0, 0)), Vector((1, 0, 0)), Vector((0, -1, 0)), u1 - u0),   # south
        (Vector((u1, v0, 0)), Vector((0, 1, 0)), Vector((1, 0, 0)), v1 - v0),    # east
        (Vector((u1, v1, 0)), Vector((-1, 0, 0)), Vector((0, 1, 0)), u1 - u0),   # north
        (Vector((u0, v1, 0)), Vector((0, -1, 0)), Vector((-1, 0, 0)), v1 - v0),  # west
    ]


def square_frame(half, k, z=0.0):
    """Face k (0 south, 1 east, 2 north, 3 west) of a square of half-size `half`: origin at the face centre."""
    a = -math.pi / 2 + k * math.pi / 2
    n = Vector((math.cos(a), math.sin(a), 0.0))
    t = Vector((-n.y, n.x, 0.0))
    return (n * half + Vector((0, 0, z)), t, Vector((0, 0, 1)), n)


# --------------------------------------------------------------------------
# architectural parts
# --------------------------------------------------------------------------


def hip_roof(mat, u0, v0, u1, v1, z, pitch=0.62, ov=1.1, soffit='wood_dark', ridge=None):
    """Hipped roof over a rectangle (eave overhang ov, rise/run pitch) with a dark soffit board."""
    x0, y0, x1, y1 = u0 - ov, v0 - ov, u1 + ov, v1 + ov
    W, D = x1 - x0, y1 - y0
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    h = min(W, D) / 2 * pitch
    b0, b1, b2, b3 = (x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)
    if abs(W - D) < 0.05:
        a = (cx, cy, z + h)
        for f in ((b0, b1, a), (b1, b2, a), (b2, b3, a), (b3, b0, a)):
            face(mat, f)
        top = [a, a]
    elif W > D:
        r0, r1 = (x0 + D / 2, cy, z + h), (x1 - D / 2, cy, z + h)
        for f in ((b0, b1, r1, r0), (b1, b2, r1), (b2, b3, r0, r1), (b3, b0, r0)):
            face(mat, f)
        top = [r0, r1]
    else:
        r0, r1 = (cx, y0 + W / 2, z + h), (cx, y1 - W / 2, z + h)
        for f in ((b0, b1, r0), (b1, b2, r1, r0), (b2, b3, r1), (b3, b0, r0, r1)):
            face(mat, f)
        top = [r0, r1]
    if soffit:
        face(soffit, [(x0 + 0.05, y0 + 0.05, z - 0.02), (x0 + 0.05, y1 - 0.05, z - 0.02),
                      (x1 - 0.05, y1 - 0.05, z - 0.02), (x1 - 0.05, y0 + 0.05, z - 0.02)])
    if ridge:
        if (Vector(top[1]) - Vector(top[0])).length > 0.1:
            tube(ridge, [top[0], top[1]], 0.12, 4)
        for (bx, by) in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)):
            d0 = math.hypot(top[0][0] - bx, top[0][1] - by)
            d1 = math.hypot(top[1][0] - bx, top[1][1] - by)
            tube(ridge, [(bx, by, z + 0.03), top[0] if d0 <= d1 else top[1]], 0.09, 4)
    return z + h


def decal(mat, pts2d, fr, off=0.04):
    """Single outward-facing polygon off the wall (windows and door leaves seen only from outside)."""
    o, a, b_, n = (Vector(x) for x in fr)
    face(mat, [o + p[0] * a + p[1] * b_ + n * off for p in pts2d])


def newari_window(fr, x, z, w, h, frame_mat='wood_dark', fancy=False):
    """Carved window: frame board, dark lattice, lintel with projecting ends."""
    decal(frame_mat, rect2(x - w / 2 - 0.18, z - 0.12, x + w / 2 + 0.18, z + h + 0.12), fr, 0.04)
    decal('dark', rect2(x - w / 2, z, x + w / 2, z + h), fr, 0.07)
    lintel(frame_mat, x - w / 2 - 0.45, x + w / 2 + 0.45, z + h + 0.12, z + h + 0.3, fr, 0.14)
    if fancy:
        decal(frame_mat, rect2(x - w / 2 - 0.45, z - 0.3, x + w / 2 + 0.45, z - 0.12), fr, 0.1)


def lintel(mat, x0, x1, z0, z1, fr, depth):
    """Projecting board: front and top faces only."""
    o, a, b_, n = (Vector(x) for x in fr)
    face(mat, [o + x0 * a + z0 * b_ + n * depth, o + x1 * a + z0 * b_ + n * depth,
               o + x1 * a + z1 * b_ + n * depth, o + x0 * a + z1 * b_ + n * depth])
    face(mat, [o + x0 * a + z1 * b_ + n * depth, o + x1 * a + z1 * b_ + n * depth,
               o + x1 * a + z1 * b_, o + x0 * a + z1 * b_])


def plain_window(fr, x, z, w, h, frame_mat='wood'):
    decal(frame_mat, rect2(x - w / 2 - 0.1, z - 0.1, x + w / 2 + 0.1, z + h + 0.1), fr, 0.03)
    decal('dark', rect2(x - w / 2 + 0.06, z + 0.06, x + w / 2 - 0.06, z + h - 0.06), fr, 0.05)


def facade(u0, v0, u1, v1, z0, floors, style, sides=(0, 1, 2, 3), spacing=2.9, door=None):
    """Windows on the faces of a rectangular wing. floors = [(z of sill, window height)], style 'newari' or 'white'."""
    for k, (o, a, n, L) in enumerate(side_frames(u0, v0, u1, v1)):
        if k not in sides or L < 2.4:
            continue
        cnt = max(1, int(L / spacing))
        for (zs, wh) in floors:
            fr = (o, a, Vector((0, 0, 1)), n)
            for i in range(cnt):
                x = (i + 0.5) * L / cnt
                if door and door[0] == k and abs(x - door[1] * L) < door[2] and zs < z0 + 2.0:
                    continue
                if style == 'white':
                    plain_window(fr, x, zs, 1.0, wh, 'wood')
                else:
                    newari_window(fr, x, zs, 1.2 if wh > 1.0 else 1.6, wh, 'wood_dark', fancy=(wh > 1.2))


def wing(u0, v0, u1, v1, base, low, eave, style='newari', floors=None, roof='tile', sides=(0, 1, 2, 3),
         door=None, pitch=0.62, ov=1.1, plinth=0.45):
    """Palace wing: walls from below the ground to the eave, floor bands, windows and a hipped tile roof."""
    wall = 'whitewash' if style == 'white' else 'brick'
    rbox('stone_dark' if style == 'white' else 'brick_dark', u0 - 0.15, v0 - 0.15, u1 + 0.15, v1 + 0.15, low - DIG, base + plinth)
    rbox(wall, u0, v0, u1, v1, base + plinth, eave)
    h = eave - base
    n = max(1, int(round((h - 0.5) / 3.1)))
    fh = (h - plinth) / n
    for i in range(1, n):
        z = base + plinth + i * fh
        rbox('wood_dark' if style != 'white' else 'stone', u0 - 0.08, v0 - 0.08, u1 + 0.08, v1 + 0.08, z - 0.12, z + 0.16)
    rbox('wood_dark', u0 - 0.12, v0 - 0.12, u1 + 0.12, v1 + 0.12, eave - 0.35, eave)
    if floors is None:
        floors = []
        for i in range(n):
            z = base + plinth + i * fh
            wh = min(1.7, fh * 0.48) if i > 0 else min(1.4, fh * 0.42)
            floors.append((z + (fh - wh) * 0.55, wh))
    facade(u0, v0, u1, v1, base + plinth, floors, style, sides=sides, door=door)
    return hip_roof(roof, u0, v0, u1, v1, eave - 0.05, pitch=pitch, ov=ov)


def struts(half, out, z_lo, z_hi, spacing=1.6, mat='wood', faces=(0, 1, 2, 3)):
    """Carved roof struts leaning from the wall (square of half-size `half`) out to the eave."""
    cnt = max(1, int(2 * half / spacing))
    for k in faces:
        o, t, _, n = square_frame(half, k)
        for i in range(cnt + 1):
            s = -half + 2 * half * i / cnt
            if abs(abs(s) - half) < 0.05:
                s *= 0.97
            p0 = o + t * s + Vector((0, 0, z_lo))
            p1 = o + n * out + t * s * (1 + out / half * 0.9) + Vector((0, 0, z_hi))
            d = p1 - p0
            g = bm(mat)
            side = t * 0.11
            nn = d.cross(t).normalized() * 0.09
            vs = [g.verts.new(P(p)) for p in (p0 - side, p0 + side, p0 + side + nn, p0 - side + nn,
                                               p1 - side, p1 + side, p1 + side + nn, p1 - side + nn)]
            for f in ((0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)):
                g.faces.new([vs[i] for i in f])


def fringe(w, z, mat='red', drop=0.4):
    """Hanging valance just inside a square eave of width w."""
    for k in range(4):
        o, t, _, n = square_frame(w / 2 - 0.06, k, z - drop)
        c = o
        if abs(n.x) > 0.5:
            box(mat, c.x, c.y, c.z, 0.04, w - 0.2, drop)
        else:
            box(mat, c.x, c.y, c.z, w - 0.2, 0.04, drop)


def pinnacle(mat, x, y, z0, r, h, segs=10):
    """Finial: drum, bulb, spike."""
    cyl(mat, x, y, z0, r, r, h * 0.22, segs)
    lathe(mat, [(r, z0 + h * 0.22), (r * 1.25, z0 + h * 0.38), (r * 0.95, z0 + h * 0.55), (r * 0.4, z0 + h * 0.62),
                (r * 0.6, z0 + h * 0.72), (0.0, z0 + h)], segs, x, y)


def gajur(z, s=1.0, mat='gilt'):
    """Gilt temple finial (gajur) on a small square seat."""
    box(mat, 0, 0, z - 0.05, 1.1 * s, 1.1 * s, 0.25 * s)
    prof = [(0.55, z + 0.2 * s), (0.7, z + 0.45 * s), (0.4, z + 0.7 * s), (0.55, z + 0.95 * s), (0.3, z + 1.25 * s),
            (0.42, z + 1.5 * s), (0.2, z + 1.9 * s), (0.25, z + 2.1 * s), (0.0, z + 2.9 * s)]
    lathe(mat, [(r * s, zz) for (r, zz) in prof], 12)


def plinth(stages, z_low, mat='brick', cap='stone', tread=0.12):
    """Square stepped plinth: stages [(w, d, h)] from the bottom; the first reaches down to z_low. Returns the top."""
    z = 0.0
    for i, (w, d, h) in enumerate(stages):
        z0 = z_low if i == 0 else z
        box(mat, 0, 0, z0, w, d, z + h - z0)
        box(cap, 0, 0, z + h - tread, w + 0.08, d + 0.08, tread)
        z += h
    return z


def pagoda(z, tiers, roof='tile', body='brick', upper='brick', trim='wood_dark', red=True, strut_mat='wood',
           doors=(0, 1, 2, 3), door_mat='wood', finial=1.0, colonnade=None, ridge=None):
    """Newari pagoda. tiers = [(wall width, wall height from the previous eave, eave width, roof rise)].
    The last roof closes to an apex. colonnade = width of a ring of posts around the ground storey."""
    for i, (w, h, e, rise) in enumerate(tiers):
        last = i == len(tiers) - 1
        zt = z + h                       # eave line of this tier
        mat = body if i == 0 else upper
        box(mat, 0, 0, z, w, w, h + 0.2)
        box(trim, 0, 0, zt - 0.55, w + 0.2, w + 0.2, 0.4)
        if i == 0:
            box(trim, 0, 0, z, w + 0.25, w + 0.25, 0.3)
            for k in doors:
                fr = square_frame(w / 2, k, z + 0.3)
                dw = min(1.6, w * 0.16)
                for x in ((-dw * 1.25, 0.0, dw * 1.25) if w > 7.0 else (0.0,)):
                    panel(door_mat, rect2(x - dw / 2 - 0.15, 0, x + dw / 2 + 0.15, min(2.9, h * 0.55) + 0.15), fr, 0.08)
                    panel('dark', rect2(x - dw / 2, 0, x + dw / 2, min(2.9, h * 0.55)),
                          (fr[0] + fr[3] * 0.08, fr[1], fr[2], fr[3]), 0.03)
                ht = min(2.9, h * 0.55) + 0.15
                panel('gilt' if door_mat == 'gilt' else 'wood', [(-dw * 1.1, ht), (dw * 1.1, ht)] +
                      [(dw * 1.1 * math.cos(math.pi * j / 8), ht + dw * 0.7 * math.sin(math.pi * j / 8)) for j in range(1, 8)], fr, 0.1)
            if colonnade:
                cnt = max(3, int(colonnade / 1.5))
                for k in range(4):
                    o, t, _, n = square_frame(colonnade / 2, k, z)
                    for j in range(cnt):
                        s = -colonnade / 2 + colonnade * j / cnt
                        p = o + t * s
                        box('wood', p.x, p.y, z, 0.32, 0.32, h - 0.3)
                rbox(trim, -colonnade / 2 - 0.2, -colonnade / 2 - 0.2, colonnade / 2 + 0.2, colonnade / 2 + 0.2, zt - 0.6, zt - 0.2)
        else:
            prev_rise = tiers[i - 1][3]
            wh = max(0.5, min(1.1, h - prev_rise - 1.0))
            for k in range(4):
                fr = square_frame(w / 2, k, z + prev_rise + 0.35)
                for x in ((-w * 0.25, w * 0.25) if w > 5.0 else (0.0,)):
                    newari_window(fr, x, 0.0, 0.9, wh)
        # roof skin from the eave up to the next wall (or an apex)
        nxt = tiers[i + 1][0] + 0.3 if not last else 0.0
        frustum(roof, 0, 0, zt, e, e, nxt, nxt, rise + (0.6 if last else 0.0), bottom=False)
        box('wood_dark', 0, 0, zt - 0.12, e - 0.15, e - 0.15, 0.12)
        if red:
            fringe(e, zt - 0.1, 'red', 0.32)
        struts(w / 2, (e - w) / 2 - 0.25, max(z + 0.3, zt - min(2.4, (e - w) * 0.9)), zt - 0.05, mat=strut_mat)
        if ridge:
            for (sx, sy) in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
                tube(ridge, [(sx * e / 2, sy * e / 2, zt + 0.05), (sx * nxt / 2, sy * nxt / 2, zt + rise + (0.6 if last else 0.0) + 0.05)],
                     0.1, 4)
        z = zt
    top = z + tiers[-1][3] + 0.6
    if finial:
        gajur(top - 0.3, finial)
    return top


def lion(x, y, z, rz, s=1.0, mat='whitewash'):
    """Seated guardian lion on a small pedestal, facing local +x after the turn rz."""
    c, sn = math.cos(rz), math.sin(rz)

    def L(px, py):
        return (x + px * c - py * sn, y + px * sn + py * c)

    box('stone', x, y, z, 1.0 * s, 0.8 * s, 0.6 * s, rz)
    zz = z + 0.6 * s
    for (px, py, pz, r) in ((-0.15, 0, 0.35, (0.38, 0.3, 0.35)), (0.05, 0, 0.75, (0.3, 0.28, 0.42)),
                            (0.18, 0, 1.25, (0.3, 0.26, 0.28))):
        q = L(px * s, py * s)
        ellipsoid(mat, (q[0], q[1], zz + pz * s), (r[0] * s, r[1] * s, r[2] * s), 8, 5)
    q = L(0.35 * s, 0)
    ellipsoid('red', (q[0], q[1], zz + 1.22 * s), (0.12 * s, 0.16 * s, 0.1 * s), 6, 4)


# --------------------------------------------------------------------------
# temples of the square (centre and turn from the OSM outlines)
# --------------------------------------------------------------------------


def place(cx, cy, rot, half_u, half_v):
    """Frame a building on the highest ground under its footprint; returns local z of the lowest ground."""
    lo, hi = ground_rect(cx, cy, rot, -half_u, -half_v, half_u, half_v)
    frame(cx, cy, hi, rot)
    return lo - hi


def maju_dega():
    """Maju Dega (OSM 367125960): Shiva temple, three tile roofs on a nine-stage plinth, steps on the east."""
    low = place(-81.6, -4.0, RAD(-17.0), 11.2, 11.2)
    st = [(22.2 - 1.35 * i, 22.2 - 1.35 * i, 0.82) for i in range(9)]
    top = plinth(st, low - DIG, 'brick', 'brick_dark', 0.1)
    # steep stair with white balustrade down the east face
    for i in range(9):
        zz = 0.82 * (i + 1)
        box('brick', 11.1 - 0.675 * i - 0.6, 0, low - DIG, 1.2, 3.4, zz - (low - DIG))
    for s in (-1, 1):
        tube('whitewash', [(11.6, s * 1.9, 0.6), (11.1 - 0.675 * 8 - 0.4, s * 1.9, top + 0.5)], 0.18, 5)
    pagoda(top, [(9.6, 4.2, 16.4, 2.1), (7.2, 3.6, 12.2, 1.9), (5.0, 2.9, 8.6, 1.7)],
           roof='tile', body='whitewash', upper='whitewash', red=True, colonnade=11.0, finial=0.75)


def kasthamandap():
    """Kasthamandap (OSM 367116836), rebuilt: open timber hall, three tile roofs, balcony on the first floor."""
    low = place(-120.5, -40.6, RAD(-11.0), 10.8, 10.8)
    top = plinth([(21.6, 21.6, 0.55), (20.6, 20.6, 0.4)], low - DIG, 'brick', 'stone', 0.12)
    z = top
    # ground floor: brick core, perimeter posts, carved railing between them
    box('brick', 0, 0, z, 12.0, 12.0, 5.0)
    cnt = 10
    for k in range(4):
        o, t, _, n = square_frame(9.7, k, z)
        for j in range(cnt):
            p = o + t * (-9.7 + 19.4 * j / cnt)
            box('wood', p.x, p.y, z, 0.38, 0.38, 4.6)
        o2, t2, _, n2 = square_frame(9.7, k, z)
        if abs(n2.x) > 0.5:
            box('wood_dark', o2.x, o2.y, z + 0.9, 0.2, 19.4, 0.25)
        else:
            box('wood_dark', o2.x, o2.y, z + 0.9, 19.4, 0.2, 0.25)
    for k in range(4):
        o, t, _, n = square_frame(6.0, k, z)
        for x in (-3.0, 0.0, 3.0):
            panel('wood', rect2(x - 0.8, 0.0, x + 0.8, 2.6), (o, t, Vector((0, 0, 1)), n), 0.08)
    box('wood_dark', 0, 0, z + 4.3, 20.0, 20.0, 0.4)
    # first roof
    z1 = z + 4.7
    frustum('tile', 0, 0, z1, 23.6, 23.6, 15.8, 15.8, 2.3, bottom=False)
    box('wood_dark', 0, 0, z1 - 0.12, 23.4, 23.4, 0.12)
    fringe(23.6, z1 - 0.1, 'red', 0.35)
    struts(9.8, 1.5, z1 - 1.8, z1 - 0.05, spacing=2.2)
    # first floor with an outward balcony
    z2 = z1 + 1.6
    box('brick', 0, 0, z1, 15.0, 15.0, 4.6)
    box('wood_dark', 0, 0, z2, 17.6, 17.6, 0.25)
    for k in range(4):
        o, t, _, n = square_frame(8.8, k, z2 + 0.25)
        if abs(n.x) > 0.5:
            box('wood', o.x, o.y, o.z, 0.12, 17.6, 0.9)
        else:
            box('wood', o.x, o.y, o.z, 17.6, 0.12, 0.9)
        fr = square_frame(7.5, k, z2 + 0.6)
        for x in (-5.0, -2.5, 0.0, 2.5, 5.0):
            newari_window(fr, x, 0.5, 1.1, 1.3)
    z3 = z2 + 3.9
    frustum('tile', 0, 0, z3, 19.8, 19.8, 10.6, 10.6, 2.5, bottom=False)
    box('wood_dark', 0, 0, z3 - 0.12, 19.6, 19.6, 0.12)
    fringe(19.8, z3 - 0.1, 'red', 0.35)
    struts(7.5, 2.0, z3 - 2.0, z3 - 0.05, spacing=1.9)
    # top storey and roof
    box('brick', 0, 0, z3, 10.0, 10.0, 4.4)
    for k in range(4):
        fr = square_frame(5.0, k, z3 + 2.3)
        for x in (-2.4, 0.0, 2.4):
            newari_window(fr, x, 0.2, 0.9, 1.0)
    z4 = z3 + 4.0
    frustum('tile', 0, 0, z4, 14.4, 14.4, 0.0, 0.0, 4.6, bottom=False)
    box('wood_dark', 0, 0, z4 - 0.12, 14.2, 14.2, 0.12)
    fringe(14.4, z4 - 0.1, 'red', 0.35)
    struts(5.0, 1.9, z4 - 1.8, z4 - 0.05, spacing=1.7)
    pinnacle('gilt', 0, 0, z4 + 4.4, 0.32, 2.0)
    # guardian lions at the east steps
    for s in (-1, 1):
        lion(11.6, s * 3.0, 0.0, 0.0, 1.0, 'stone')


def trailokya_mohan():
    """Trailokya Mohan Narayan (OSM 2829186662): three tile roofs on a five-stage plinth, Garuda in front."""
    low = place(-71.55, -37.86, RAD(-11.0), 6.4, 6.4)
    st = [(12.8 - 1.05 * i, 12.8 - 1.05 * i, 0.7) for i in range(5)]
    top = plinth(st, low - DIG, 'brick', 'brick_dark', 0.1)
    pagoda(top, [(6.6, 4.0, 10.6, 1.8), (5.0, 3.1, 8.2, 1.6), (3.6, 2.4, 6.0, 1.4)], roof='tile', red=True, finial=0.6)


def garuda():
    """Kneeling Garuda on its pillar, facing Trailokya Mohan."""
    x, y = -75.6, -31.6
    low, hi = ground_rect(x, y, 0.0, -1.2, -1.2, 1.2, 1.2)
    frame(x, y, hi, RAD(-101.0))
    box('stone', 0, 0, low - hi - DIG, 2.0, 2.0, DIG + 0.6 + hi - low)
    box('stone', 0, 0, 0.6, 1.4, 1.4, 1.0)
    ellipsoid('statue', (0, 0, 2.15), (0.5, 0.45, 0.6), 8, 5)
    ellipsoid('statue', (0.1, 0, 2.95), (0.28, 0.28, 0.3), 8, 5)
    for s in (-1, 1):
        panel('statue', [(0, 0), (0.9, 0.3), (0.6, 1.3), (0.1, 1.0)], (Vector((0, s * 0.35, 1.9)), Vector((-1, 0, 0)), Vector((0, 0, 1)),
                                                                    Vector((0, s, 0))), 0.06)


def narayan():
    """Narayan temple (OSM 223969854) north of Maju Dega: three tile roofs on a stepped plinth."""
    low = place(-70.9, 16.7, RAD(-21.0), 6.3, 6.3)
    st = [(12.6 - 1.1 * i, 12.6 - 1.1 * i, 0.75) for i in range(4)]
    top = plinth(st, low - DIG, 'brick', 'brick_dark', 0.1)
    pagoda(top, [(6.8, 3.8, 10.8, 1.8), (5.2, 3.0, 8.4, 1.6), (3.8, 2.3, 6.2, 1.4)], roof='tile', red=True, finial=0.6)


def shiva_parvati():
    """Shiva Parvati temple (OSM 371764562): two-storey house temple on a two-stage plinth, one hipped roof."""
    low = place(-50.1, 12.5, RAD(-19.0), 7.9, 5.5)
    box('brick', 0, 0, low - DIG, 15.8, 11.0, DIG - low + 0.9)
    box('stone', 0, 0, 0.78, 15.9, 11.1, 0.12)
    box('brick', 0, 0, 0.9, 14.2, 9.6, 0.9)
    box('stone', 0, 0, 1.68, 14.3, 9.7, 0.12)
    z = 1.8
    rbox('brick', -6.0, -3.6, 6.0, 3.6, z, z + 6.4)
    rbox('wood_dark', -6.1, -3.7, 6.1, 3.7, z + 3.0, z + 3.3)
    rbox('wood_dark', -6.15, -3.75, 6.15, 3.75, z + 6.0, z + 6.4)
    facade(-6.0, -3.6, 6.0, 3.6, z, [(z + 0.4, 2.0), (z + 3.9, 1.4)], 'newari', spacing=2.4)
    # the window on the south face where Shiva and Parvati look out
    fr = (Vector((0, -3.6, 0)), Vector((1, 0, 0)), Vector((0, 0, 1)), Vector((0, -1, 0)))
    panel('gilt_dark', rect2(-1.4, z + 3.7, 1.4, z + 5.4), fr, 0.1)
    for x in (-0.6, 0.6):
        ellipsoid('whitewash', (x, -3.72, z + 4.6), (0.25, 0.12, 0.45), 6, 4)
    for (u0, v0, u1, v1) in ((-6.0, -3.6, 6.0, 3.6),):
        hip_roof('tile', u0, v0, u1, v1, z + 6.35, pitch=0.7, ov=1.6, ridge='tile_dark')
    for x in (-2.4, 0.0, 2.4):
        pinnacle('gilt', x, 0, z + 6.35 + 3.6, 0.16, 1.2)


def jagannath():
    """Jagannath temple (OSM 338859036): two tile roofs on a three-stage plinth."""
    low = place(21.7, 38.4, RAD(-11.0), 7.3, 7.2)
    st = [(14.5, 14.3, 0.7), (12.6, 12.4, 0.7), (10.8, 10.6, 0.7)]
    top = plinth(st, low - DIG, 'brick', 'stone', 0.12)
    pagoda(top, [(8.2, 4.4, 12.6, 2.0), (5.8, 3.0, 9.0, 2.0)], roof='tile', red=True, finial=0.7)


def gopinath():
    """Gopinath temple (OSM 338859028): three tile roofs on a stepped plinth."""
    low = place(30.3, 54.3, RAD(-12.0), 5.1, 5.1)
    st = [(10.2 - 0.9 * i, 10.2 - 0.9 * i, 0.7) for i in range(3)]
    top = plinth(st, low - DIG, 'brick', 'stone', 0.12)
    pagoda(top, [(5.6, 3.6, 9.0, 1.6), (4.4, 2.8, 7.2, 1.5), (3.2, 2.2, 5.4, 1.3)], roof='tile', red=True, finial=0.5)


def kageshwor():
    """Kageshwor temple (OSM 338859050): Newari ground storey under one roof, white shikhara above."""
    low = place(42.0, 75.5, RAD(-14.0), 5.4, 5.4)
    top = plinth([(10.8, 10.8, 0.8), (9.4, 9.4, 0.7)], low - DIG, 'brick', 'stone', 0.12)
    z = top
    box('brick', 0, 0, z, 7.2, 7.2, 4.2)
    box('wood_dark', 0, 0, z + 3.85, 7.4, 7.4, 0.35)
    for k in range(4):
        fr = square_frame(3.6, k, z)
        panel('wood', rect2(-0.9, 0, 0.9, 2.4), fr, 0.08)
        panel('dark', rect2(-0.7, 0, 0.7, 2.2), (fr[0] + fr[3] * 0.08, fr[1], fr[2], fr[3]), 0.03)
    frustum('tile', 0, 0, z + 4.2, 10.4, 10.4, 6.0, 6.0, 1.5, bottom=False)
    box('wood_dark', 0, 0, z + 4.08, 10.2, 10.2, 0.12)
    fringe(10.4, z + 4.1, 'red', 0.3)
    struts(3.6, 1.3, z + 2.4, z + 4.15)
    # white shikhara on top
    zz = z + 5.7
    box('whitewash', 0, 0, zz - 0.3, 5.6, 5.6, 0.8)
    g = bm('whitewash')
    prev = None
    for k in range(9):
        t = k / 8
        hw = 2.6 - 2.1 * t ** 1.5
        zk = zz + 0.5 + 6.0 * t
        ring = [g.verts.new(P((sx * hw, sy * hw, zk))) for (sx, sy) in ((1, -1), (1, 1), (-1, 1), (-1, -1))]
        if prev:
            for j in range(4):
                m = (j + 1) % 4
                g.faces.new([prev[j], prev[m], ring[m], ring[j]])
        prev = ring
    g.faces.new(prev)
    lathe('whitewash', [(0.75, zz + 6.5), (0.95, zz + 6.75), (0.6, zz + 7.1), (0.15, zz + 7.25)], 10)
    pinnacle('gilt', 0, 0, zz + 7.2, 0.15, 1.0)


def kal_bhairab():
    """Kal Bhairab (OSM 392523490): the black stone image on its platform."""
    low = place(9.1, 47.1, RAD(-12.0), 2.85, 2.85)
    box('stone', 0, 0, low - DIG, 5.6, 5.6, DIG - low + 0.7)
    box('stone_dark', 0, -0.6, 0.7, 3.4, 2.2, 0.6)
    box('statue', 0, -0.3, 1.3, 3.2, 0.6, 3.6)        # stele behind the figure
    ellipsoid('statue', (0, -0.95, 2.6), (0.9, 0.55, 1.2), 8, 5)
    ellipsoid('statue', (0, -1.05, 3.95), (0.5, 0.4, 0.5), 8, 5)
    ellipsoid('gilt_dark', (0, -1.0, 4.5), (0.45, 0.3, 0.22), 8, 4)
    for s in (-1, 1):
        tube('statue', [(s * 0.8, -0.9, 3.2), (s * 1.4, -1.1, 3.9), (s * 1.6, -1.0, 4.4)], 0.16, 5)
        tube('statue', [(s * 0.6, -1.0, 2.0), (s * 1.3, -1.3, 1.5)], 0.2, 5)


def taleju_bell():
    """Taleju Bell (OSM 367127292): the great bell hung in a roofed frame on a stone platform."""
    low = place(-29.96, 30.8, RAD(-22.0), 3.9, 3.7)
    box('stone', 0, 0, low - DIG, 7.8, 7.4, DIG - low + 1.0)
    box('stone_dark', 0, 0, 1.0, 5.6, 5.6, 0.4)
    for (x, y) in ((-2.2, -2.2), (2.2, -2.2), (2.2, 2.2), (-2.2, 2.2)):
        box('wood_dark', x, y, 1.4, 0.4, 0.4, 3.6)
    box('wood_dark', 0, 0, 4.8, 5.0, 5.0, 0.4)
    lathe('gilt_dark', [(0.0, 2.7), (1.25, 2.75), (1.1, 3.1), (0.9, 3.9), (0.75, 4.25), (0.0, 4.35)], 14)
    tube('dark', [(0, 0, 4.3), (0, 0, 4.85)], 0.08, 4)
    frustum('tile', 0, 0, 5.2, 7.2, 7.2, 1.4, 1.4, 1.8, bottom=False)
    box('wood_dark', 0, 0, 5.08, 7.0, 7.0, 0.12)
    fringe(7.2, 5.1, 'red', 0.3)
    frustum('tile', 0, 0, 7.0, 2.6, 2.6, 0.0, 0.0, 1.0, bottom=True)
    pinnacle('gilt', 0, 0, 7.9, 0.12, 0.9)


def laxmi_narayan_sattal():
    """Laxmi Narayan sattal (OSM 367118994): two-storey rest house, open ground floor, hipped tile roof."""
    low = place(-96.2, -28.3, RAD(-9.0), 6.8, 5.7)
    rbox('brick', -6.8, -5.7, 6.8, 5.7, low - DIG, 0.6)
    rbox('brick', -5.2, -4.1, 5.2, 4.1, 0.6, 6.4)
    for k, (o, a, n, L) in enumerate(side_frames(-6.6, -5.5, 6.6, 5.5)):
        cnt = int(L / 1.8)
        for i in range(cnt + 1):
            p = o + a * (L * i / cnt)
            box('wood', p.x, p.y, 0.6, 0.3, 0.3, 2.9)
    rbox('wood_dark', -6.8, -5.7, 6.8, 5.7, 3.5, 3.8)
    rbox('brick', -6.6, -5.5, 6.6, 5.5, 3.8, 6.4)
    facade(-6.6, -5.5, 6.6, 5.5, 3.8, [(4.4, 1.3)], 'newari', spacing=2.2)
    rbox('wood_dark', -6.75, -5.65, 6.75, 5.65, 6.1, 6.45)
    hip_roof('tile', -6.6, -5.5, 6.6, 5.5, 6.4, pitch=0.62, ov=1.3, ridge='tile_dark')


def white_shikhara():
    """Small white shikhara south-east of Maju Dega (OSM 840573570)."""
    low = place(-64.5, -15.3, RAD(-17.0), 1.5, 1.5)
    box('stone', 0, 0, low - DIG, 3.6, 3.6, DIG - low + 0.5)
    box('whitewash', 0, 0, 0.5, 2.8, 2.8, 2.2)
    fr = square_frame(1.4, 1, 0.5)
    panel('dark', arch2(0.8, 1.5), fr, 0.04)
    g = bm('whitewash')
    prev = None
    for k in range(9):
        t = k / 8
        hw = 1.55 - 1.15 * t ** 1.6
        zk = 2.7 + 4.4 * t
        ring = [g.verts.new(P((sx * hw, sy * hw, zk))) for (sx, sy) in ((1, -1), (1, 1), (-1, 1), (-1, -1))]
        if prev:
            for j in range(4):
                m = (j + 1) % 4
                g.faces.new([prev[j], prev[m], ring[m], ring[j]])
        prev = ring
    g.faces.new(prev)
    lathe('whitewash', [(0.5, 7.1), (0.62, 7.3), (0.4, 7.6), (0.1, 7.7)], 10)
    pinnacle('gilt', 0, 0, 7.65, 0.1, 0.8)


def platforms():
    """Low stone platforms (dabali) of the square, from their OSM outlines (local to the anchor)."""
    for (poly, h) in (
        ([(-67.86, -31.99), (-63.2, -32.98), (-64.9, -40.88), (-59.92, -41.93), (-59.21, -42.09), (-56.5, -29.47), (-66.84, -27.26)], 1.0),
        ([(-68.58, -6.52), (-63.81, -8.2), (-63.66, -6.28), (-63.6, -4.77), (-64.02, -3.07), (-64.8, -1.52), (-65.77, -0.86),
          (-66.85, -0.48)], 0.5),
    ):
        hs = [terrain(x, y) for (x, y) in poly]
        cx = sum(x for (x, _) in poly) / len(poly)
        cy = sum(y for (_, y) in poly) / len(poly)
        hs.append(terrain(cx, cy))
        frame(0, 0, 0, 0)
        prism('paving', poly, min(hs) - DIG, (min(hs) + max(hs)) / 2 + h * 0.7, side='brick')


# --------------------------------------------------------------------------
# Taleju temple and its compound
# --------------------------------------------------------------------------


def small_shrine(x, y, z0, s=1.0):
    """Two-roofed corner shrine on the Taleju plinth."""
    box('brick', x, y, z0, 2.6 * s, 2.6 * s, 0.6 * s)
    box('brick', x, y, z0 + 0.6 * s, 1.8 * s, 1.8 * s, 2.0 * s)
    frustum('tile_dark', x, y, z0 + 2.4 * s, 3.4 * s, 3.4 * s, 1.5 * s, 1.5 * s, 0.75 * s, bottom=True)
    box('brick', x, y, z0 + 3.1 * s, 1.3 * s, 1.3 * s, 0.8 * s)
    frustum('tile_dark', x, y, z0 + 3.8 * s, 2.5 * s, 2.5 * s, 0.0, 0.0, 0.9 * s, bottom=True)
    pinnacle('gilt', x, y, z0 + 4.6 * s, 0.08 * s, 0.6 * s, 8)


def taleju():
    """Taleju (OSM 2829201616): three copper-gilt roofs, 35 m, on a twelve-stage plinth inside its walled compound."""
    rot = RAD(-12.5)
    low = place(94.5, 66.7, rot, 23.8, 22.6)
    _, top_ground = ground_rect(94.5, 66.7, rot, -23.8, -22.6, 23.8, 22.6)
    # compound wall with tiled coping, and a tiled shop arcade along the south and west sides that
    # follows the ground of the street outside
    hw, hd = 23.8, 22.6
    for (u0, v0, u1, v1) in ((-hw, -hd, hw, -hd + 0.6), (-hw, hd - 0.6, hw, hd), (-hw, -hd, -hw + 0.6, hd), (hw - 0.6, -hd, hw, hd)):
        rbox('brick', u0, v0, u1, v1, low - DIG, 3.0)
        hip_roof('tile_dark', u0, v0, u1, v1, 3.0, pitch=0.5, ov=0.25, soffit=None)
    for (u0, v0, u1, v1, k) in ((-hw, -hd - 3.0, -3.6, -hd, 0), (3.6, -hd - 3.0, hw, -hd, 0), (-hw - 3.0, -hd, -hw, hd, 3)):
        _, ghi = ground_rect(94.5, 66.7, rot, u0, v0, u1, v1)
        g = min(ghi - top_ground, 0.0)
        e, t = g + 2.6, min(g + 3.4, 2.95)
        rbox('wood_dark', u0, v0, u1, v1, e, e + 0.15)
        if k == 0:
            q = [(u0 - 0.3, v0 - 0.4, e - 0.05), (u1 + 0.3, v0 - 0.4, e - 0.05), (u1 + 0.3, v1, t), (u0 - 0.3, v1, t)]
            for i in range(9):
                box('wood', u0 + (u1 - u0) * i / 8, v0 + 0.3, low - DIG, 0.22, 0.22, e - low + DIG)
        else:
            q = [(u0 - 0.4, v1 + 0.3, e - 0.05), (u0 - 0.4, v0 - 0.3, e - 0.05), (u1, v0 - 0.3, t), (u1, v1 + 0.3, t)]
            for i in range(16):
                box('wood', u0 + 0.3, v0 + (v1 - v0) * i / 15, low - DIG, 0.22, 0.22, e - low + DIG)
        face('tile', q)
        face('wood_dark', [(x, y, z - 0.03) for (x, y, z) in reversed(q)])
    # gate in the south wall, at the level of the street outside
    _, gh = ground_rect(94.5, 66.7, rot, -3.0, -hd - 3.0, 3.0, -hd)
    gz = min(gh - top_ground, 0.0)
    box('brick', 0, -hd + 0.3, low - DIG, 6.0, 1.6, gz + 5.4 - low + DIG)
    fr = (Vector((0, -hd - 0.5, gz)), Vector((1, 0, 0)), Vector((0, 0, 1)), Vector((0, -1, 0)))
    panel('wood', rect2(-1.3, 0, 1.3, 3.0), fr, 0.06)
    panel('gilt', [(-1.6, 3.0), (1.6, 3.0)] + [(1.6 * math.cos(math.pi * j / 8), 3.0 + 1.1 * math.sin(math.pi * j / 8)) for j in range(1, 8)], fr, 0.08)
    hip_roof('tile', -3.0, -hd - 0.5, 3.0, -hd + 1.1, gz + 5.4, pitch=0.7, ov=0.8)
    # twelve-stage plinth: eight broad steps, then four tall stages; the temple faces south
    st = [(38.0 - 1.6 * i, 36.0 - 1.6 * i, 0.72) for i in range(8)]
    st += [(22.4, 22.4, 1.25), (19.8, 19.8, 1.1), (17.4, 17.4, 1.0), (15.4, 15.4, 0.9)]
    top = plinth(st, low - DIG, 'brick', 'brick_dark', 0.12)
    # white coping and the low wall round the ninth stage
    z9 = 0.72 * 8 + 1.25
    for (u0, v0, u1, v1) in ((-11.2, -11.2, 11.2, -10.9), (-11.2, 10.9, 11.2, 11.2), (-11.2, -11.2, -10.9, 11.2), (10.9, -11.2, 11.2, 11.2)):
        rbox('brick', u0, v0, u1, v1, z9, z9 + 0.9)
        rbox('whitewash', u0 - 0.05, v0 - 0.05, u1 + 0.05, v1 + 0.05, z9 + 0.9, z9 + 1.05)
    # stair up the middle of the south face
    for i in range(12):
        zz = sum(s[2] for s in st[:i + 1])
        half = st[i][1] / 2
        box('brick', 0, -half - 0.45, low - DIG, 3.2, 0.95, zz - (low - DIG))
    # twelve small shrines on the eighth stage
    z8 = 0.72 * 8
    r = 12.8
    for (sx, sy) in ((-1, -1), (1, -1), (1, 1), (-1, 1), (-0.4, -1), (0.4, -1), (-0.4, 1), (0.4, 1),
                     (-1, -0.4), (-1, 0.4), (1, -0.4), (1, 0.4)):
        small_shrine(sx * r, sy * r, z8, 1.0)
    pagoda(top, [(11.0, 7.4, 19.0, 3.0), (8.4, 5.2, 14.0, 2.5), (6.0, 3.9, 9.8, 2.7)],
           roof='copper', body='brick', upper='brick', red=False, strut_mat='wood', door_mat='gilt', finial=1.35,
           ridge='gilt', doors=(0,))
    # hanging banners on the corners of the lowest roof
    for (sx, sy) in ((1, -1), (-1, -1)):
        face('cloth', [(sx * 9.1, sy * 9.1, top + 6.0), (sx * 9.1, sy * 9.1, top + 4.2), (sx * 9.2, sy * 9.2 - 0.6, top + 5.0)])


# --------------------------------------------------------------------------
# Hanuman Dhoka palace (laid out in its own frame, turned 10 degrees clockwise)
# --------------------------------------------------------------------------

PAL_ROT = RAD(-10.0)


def pal_ground(u0, v0, u1, v1):
    lo, hi = ground_rect(0.0, 0.0, PAL_ROT, u0, v0, u1, v1, 3.0)
    return lo, hi


def pwing(u0, v0, u1, v1, height, style='newari', **kw):
    """Palace wing on its own ground: floor at the highest ground under it, eave `height` above."""
    lo, hi = pal_ground(u0, v0, u1, v1)
    frame(0, 0, 0, PAL_ROT)
    return hi, wing(u0, v0, u1, v1, hi, lo, hi + height, style, **kw)


def tower(cu, cv, w, d, base_h, tiers, roof='tile'):
    """Palace tower (Basantapur and its kind): a brick block, then storeys under stacked roofs."""
    lo, hi = pal_ground(cu - w / 2, cv - d / 2, cu + w / 2, cv + d / 2)
    frame(0, 0, 0, PAL_ROT)
    rbox('brick_dark', cu - w / 2 - 0.15, cv - d / 2 - 0.15, cu + w / 2 + 0.15, cv + d / 2 + 0.15, lo - DIG, hi + 0.5)
    rbox('brick', cu - w / 2, cv - d / 2, cu + w / 2, cv + d / 2, hi + 0.5, hi + base_h - 1.7)
    facade(cu - w / 2, cv - d / 2, cu + w / 2, cv + d / 2, hi + 0.5,
           [(hi + 0.5 + 3.4 * i + 1.0, 1.5) for i in range(int((base_h - 1.0) / 3.4))], 'newari', spacing=2.6)
    c = XF[0] @ Vector((cu, cv, hi))
    frame(c.x, c.y, c.z, PAL_ROT)
    # broad skirt roof over the brick block
    zs = base_h - 0.2
    frustum(roof, 0, 0, zs - 1.6, w + 3.2, d + 3.2, tiers[0][0] + 0.4, tiers[0][0] + 0.4, 1.8, bottom=False)
    box('wood_dark', 0, 0, zs - 1.72, w + 3.0, d + 3.0, 0.12)
    for k in range(4):
        o, t, _, n = square_frame(1.0, k)
        half = (w if abs(n.x) > 0.5 else d) / 2
        span = (d if abs(n.x) > 0.5 else w) / 2
        for i in range(int(span * 2 / 1.7) + 1):
            s = -span + i * 1.7
            p0 = n * half + t * s + Vector((0, 0, zs - 3.4))
            p1 = n * (half + 1.4) + t * s + Vector((0, 0, zs - 1.65))
            tube('wood', [p0, p1], 0.1, 4)
    z = base_h
    for (tw, th, e, rise) in tiers:
        box('brick', 0, 0, z - 2.0, tw, tw, th + 2.0)
        box('wood_dark', 0, 0, z + th - 0.5, tw + 0.2, tw + 0.2, 0.4)
        for k in range(4):
            fr = square_frame(tw / 2, k, z)
            for x in ((-tw * 0.25, tw * 0.25) if tw > 6 else (0.0,)):
                newari_window(fr, x, max(0.4, (th - rise) * 0.35), 1.3, 1.3, fancy=True)
        zt = z + th
        frustum(roof, 0, 0, zt - rise, e, e, tw + 0.2, tw + 0.2, rise, bottom=False)
        box('wood_dark', 0, 0, zt - rise - 0.12, e - 0.15, e - 0.15, 0.12)
        struts(tw / 2, (e - tw) / 2 - 0.2, zt - rise - 1.9, zt - rise - 0.05, spacing=1.5)
        z = zt
    tw = tiers[-1][0]
    frustum(roof, 0, 0, z, tw + 2.6, tw + 2.6, 0.0, 0.0, 2.6, bottom=True)
    box('wood_dark', 0, 0, z - 0.12, tw + 2.4, tw + 2.4, 0.12)
    pinnacle('gilt', 0, 0, z + 2.5, 0.2, 1.3)


def panch_mukhi():
    """Panch Mukhi Hanuman: the round five-roofed tower in the north-east corner of Nasal Chowk."""
    cu, cv = 55.0, 16.0
    lo, hi = pal_ground(cu - 4.5, cv - 4.5, cu + 4.5, cv + 4.5)
    frame(0, 0, 0, PAL_ROT)
    c = XF[0] @ Vector((cu, cv, hi))
    frame(c.x, c.y, c.z, 0.0)
    cyl('brick_dark', 0, 0, lo - hi - DIG, 5.0, 5.0, DIG + hi - lo + 0.6, 16)
    z = 0.6
    r = 4.0
    for i in range(5):
        h = 3.4 if i == 0 else 2.5 - 0.15 * i
        cyl('brick', 0, 0, z, r, r, h + 0.2, 16)
        cyl('wood_dark', 0, 0, z + h - 0.4, r + 0.12, r + 0.12, 0.35, 16)
        zt = z + h
        e = r + 1.5
        rn = max(0.6, r - 0.7)
        lathe('tile', [(e, zt), (rn + 0.1, zt + 1.4)], 16)
        cyl('wood_dark', 0, 0, zt - 0.12, e - 0.1, e - 0.1, 0.12, 16)
        z = zt + 1.4 - 1.0
        r = rn
    lathe('tile', [(r + 0.9, z + 1.0), (0.0, z + 2.3)], 16)
    pinnacle('gilt', 0, 0, z + 2.2, 0.2, 1.4)


def hanuman_gate(u, v):
    """Hanuman Dhoka: the painted gate in the north front, the red-draped Hanuman on his plinth with an umbrella, lions."""
    lo, hi = pal_ground(u - 5.0, v - 0.5, u + 5.0, v + 4.0)
    frame(0, 0, 0, PAL_ROT)
    c = XF[0] @ Vector((u, v, hi))
    frame(c.x, c.y, c.z, PAL_ROT)
    fr = (Vector((0, 0.02, 0)), Vector((-1, 0, 0)), Vector((0, 0, 1)), Vector((0, 1, 0)))
    panel('green', rect2(-2.6, 0, 2.6, 5.4), fr, 0.1)
    panel('gilt', rect2(-1.4, 0, 1.4, 3.4), (fr[0] + fr[3] * 0.1, fr[1], fr[2], fr[3]), 0.08)
    panel('dark', rect2(-1.1, 0, 1.1, 3.1), (fr[0] + fr[3] * 0.18, fr[1], fr[2], fr[3]), 0.03)
    panel('gilt', [(-2.0, 3.6), (2.0, 3.6)] + [(2.0 * math.cos(math.pi * j / 10), 3.6 + 1.6 * math.sin(math.pi * j / 10))
                                               for j in range(1, 10)], (fr[0] + fr[3] * 0.1, fr[1], fr[2], fr[3]), 0.08)
    for s in (-1, 1):
        lion(s * 2.2, 1.4, lo - hi + 0.0, -math.pi / 2 + math.pi, 0.9, 'stone')
    # Hanuman on his plinth, west of the gate
    x, y = 4.6, 1.8
    box('stone', x, y, lo - hi - DIG, 2.0, 2.0, DIG + hi - lo + 1.4)
    ellipsoid('cloth', (x, y, 2.3), (0.45, 0.4, 0.75), 8, 5)
    ellipsoid('red', (x, y, 3.2), (0.3, 0.3, 0.33), 8, 5)
    tube('wood', [(x + 0.7, y, 1.4), (x + 0.7, y, 5.2)], 0.05, 4)
    lathe('red', [(1.3, 5.0), (0.0, 5.6)], 12, x + 0.7, y)
    lathe('red', [(0.0, 4.95), (1.3, 5.0)], 12, x + 0.7, y)


def pratap_column(u, v):
    """Pratap Malla's column: the king and his family on a lotus capital atop a stone pillar."""
    lo, hi = pal_ground(u - 1.5, v - 1.5, u + 1.5, v + 1.5)
    frame(0, 0, 0, PAL_ROT)
    c = XF[0] @ Vector((u, v, hi))
    frame(c.x, c.y, c.z, PAL_ROT)
    box('stone', 0, 0, lo - hi - DIG, 2.6, 2.6, DIG + hi - lo + 0.6)
    box('stone', 0, 0, 0.6, 1.8, 1.8, 0.6)
    cyl('stone', 0, 0, 1.2, 0.38, 0.32, 6.4, 10)
    lathe('stone', [(0.35, 7.6), (0.8, 7.9), (0.85, 8.1), (0.0, 8.15)], 10)
    box('stone_dark', 0, 0, 8.1, 1.4, 0.9, 0.3)
    ellipsoid('statue', (0, 0, 8.85), (0.45, 0.35, 0.5), 8, 5)
    ellipsoid('statue', (0, 0, 9.55), (0.2, 0.2, 0.24), 8, 4)
    tube('statue', [(0.5, 0, 8.4), (0.5, 0, 10.4)], 0.03, 4)
    lathe('gilt_dark', [(0.5, 10.4), (0.0, 10.7)], 8, 0.5, 0)


def palace():
    """Hanuman Dhoka palace wings from the OSM outlines, in the palace frame (u along 10 degrees south of east)."""
    frame(0, 0, 0, PAL_ROT)
    # Nasal Chowk: the white west wing and the north range with the gate (OSM 841594830)
    pwing(24.2, -32.2, 35.8, 8.6, 13.0, 'white', pitch=0.55)
    pwing(6.0, 8.6, 41.0, 21.1, 12.5, 'white', pitch=0.55, door=(2, 0.63, 2.0))
    hanuman_gate(28.5, 21.1)
    # Gaddi Baithak (OSM 495002778): white neo-classical range facing the square on the west
    gb, _ = pwing(-36.4, -49.4, 9.4, -32.2, 12.0, 'white', pitch=0.45, ov=0.6)
    g2, _ = pwing(-34.5, -32.2, -27.5, -11.2, 12.0, 'white', pitch=0.45, ov=0.6)
    frame(0, 0, 0, PAL_ROT)
    for (v0, v1, base) in ((-49.4, -32.2, gb), (-32.2, -11.2, g2)):
        u = -36.4 if v0 < -40 else -34.5
        cnt = int((v1 - v0) / 2.6)
        for i in range(cnt + 1):
            v = v0 + 0.4 + (v1 - v0 - 0.8) * i / cnt
            cyl('whitewash', u - 1.6, v, base + 0.45, 0.28, 0.24, 7.0, 8)
        rbox('whitewash', u - 2.2, v0, u, v1, base + 7.45, base + 8.0)
        rbox('stone', u - 2.2, v0, u - 1.0, v1, base - 1.5, base + 0.45)
        for i in range(cnt):
            v = v0 + 0.4 + (v1 - v0 - 0.8) * (i + 0.5) / cnt
            frustum('whitewash', u - 2.25, v, base + 8.0, 0.2, 1.6, 0.2, 0.0, 0.7, bottom=False)
    # older brick ranges between the square and Nasal Chowk
    pwing(-12.8, -32.5, 5.5, -10.8, 10.0)
    pwing(5.5, -22.0, 24.3, -11.3, 10.0)
    pwing(-3.9, -10.8, 3.5, 10.8, 10.0)
    pwing(-19.8, -19.3, -12.6, -10.5, 9.0)
    pwing(-19.5, 15.4, -8.5, 24.0, 9.0)
    pwing(9.3, -44.3, 31.6, -32.2, 10.0)
    # the diagonal range on the square (OSM 2830305600), in its own frame
    lo, hi = ground_rect(-29.63, 6.88, RAD(54.0), -15.0, -3.2, 15.0, 3.2)
    frame(-29.63, 6.88, 0.0, RAD(54.0))
    wing(-15.0, -3.2, 15.0, 3.2, hi, lo, hi + 9.0)
    # Degutaleju (OSM 1814160084): temple rising from the palace roof
    base, _ = pwing(-8.6, 11.2, 6.2, 25.7, 9.5, roof='tile_dark', pitch=0.4, ov=0.6)
    frame(0, 0, 0, PAL_ROT)
    c = XF[0] @ Vector((-1.2, 18.45, base + 9.5))
    frame(c.x, c.y, c.z, PAL_ROT)
    pagoda(0.0, [(9.0, 4.6, 13.6, 2.2), (7.0, 3.6, 10.6, 2.0), (5.0, 2.8, 8.0, 2.2)], roof='copper', body='brick',
           red=False, ridge='gilt', finial=0.9, doors=())
    pratap_column(-2.0, 31.5)
    # Basantapur tower (OSM 1813870942): nine storeys over Basantapur square
    tower(39.9, -36.8, 16.8, 13.4, 12.5, [(10.0, 4.8, 16.4, 2.1), (8.6, 4.4, 14.2, 2.0), (7.4, 4.0, 12.2, 1.9)])
    pwing(51.0, -42.0, 64.8, -28.4, 10.5)
    # Lohan Chowk range (OSM 24628021) with two of the corner towers
    pwing(60.1, -43.6, 99.9, -31.2, 10.0)
    pwing(60.1, -31.2, 72.9, -3.8, 10.0)
    pwing(86.0, -31.2, 100.0, -4.0, 10.0)
    pwing(72.8, -13.8, 86.0, -3.9, 10.0)
    tower(94.0, -37.6, 9.0, 9.0, 11.0, [(7.0, 3.8, 10.8, 1.8)])
    tower(94.5, -9.0, 8.0, 8.0, 11.0, [(6.4, 3.6, 10.0, 1.7), (5.2, 3.0, 8.4, 1.5)])
    # Mul Chowk range (OSM 24679481)
    pwing(60.8, -3.0, 94.5, 4.4, 10.5)
    pwing(60.4, 19.6, 95.6, 29.5, 10.5)
    pwing(60.8, 4.4, 70.2, 19.6, 10.5)
    pwing(86.0, 4.4, 95.0, 19.6, 10.5)
    # Mohan Chowk (OSM 24679479) round its three courts
    pwing(33.3, 30.6, 40.6, 71.0, 11.0)
    pwing(40.9, 21.4, 60.4, 31.0, 11.0)
    pwing(51.0, 31.0, 61.0, 51.8, 11.0)
    pwing(40.6, 44.2, 53.0, 52.5, 11.0)
    pwing(47.4, 52.5, 53.5, 71.0, 11.0)
    pwing(40.6, 58.8, 47.4, 61.4, 9.0)
    pwing(40.6, 63.8, 47.4, 71.0, 11.0)
    panch_mukhi()
    # the stage platform in Nasal Chowk
    lo, hi = pal_ground(42.0, -12.0, 50.0, -6.0)
    frame(0, 0, 0, PAL_ROT)
    rbox('stone', 42.0, -12.0, 50.0, -6.0, lo - DIG, hi + 0.6)


# --------------------------------------------------------------------------
# Kumari Ghar
# --------------------------------------------------------------------------


def kumari_ghar():
    """Kumari Ghar (OSM 5377995): brick quadrangle round Kumari Chowk, carved windows, lions at the door."""
    frame(0, 0, 0, PAL_ROT)
    lo, hi = pal_ground(-52.0, -83.0, -31.0, -57.6)
    base = hi
    for (u0, v0, u1, v1) in ((-52.0, -67.1, -31.0, -57.6), (-52.0, -83.0, -31.0, -74.0), (-52.0, -74.0, -45.8, -67.1),
                             (-39.2, -74.0, -31.0, -67.1)):
        frame(0, 0, 0, PAL_ROT)
        wing(u0, v0, u1, v1, base, lo, base + 9.6, 'newari', pitch=0.55, ov=1.0, plinth=0.7,
             floors=[(base + 1.2, 1.3), (base + 4.2, 1.5), (base + 7.2, 1.3)], door=(2, 0.43, 1.6))
    frame(0, 0, 0, PAL_ROT)
    # the carved door with its torana on the north front
    u = -52.0 + 0.43 * 21.0
    fr = (Vector((u, -57.6 + 0.02, base + 0.7)), Vector((-1, 0, 0)), Vector((0, 0, 1)), Vector((0, 1, 0)))
    panel('wood', rect2(-1.0, 0, 1.0, 2.6), fr, 0.12)
    panel('dark', rect2(-0.7, 0, 0.7, 2.3), (fr[0] + fr[3] * 0.12, fr[1], fr[2], fr[3]), 0.03)
    panel('wood', [(-1.4, 2.6), (1.4, 2.6)] + [(1.4 * math.cos(math.pi * j / 8), 2.6 + 1.3 * math.sin(math.pi * j / 8)) for j in range(1, 8)],
          fr, 0.14)
    for s in (-1, 1):
        lion(u + s * 2.6, -56.6, base - 0.1, math.pi / 2, 1.0, 'whitewash')
    for x in range(4):
        rbox('stone', u - 1.6, -57.6 + 0.35 * x, u + 1.6, -57.6 + 0.35 * (x + 1), base - DIG + lo - hi, base + 0.7 - 0.17 * x)


# --------------------------------------------------------------------------
# assemble
# --------------------------------------------------------------------------


def clear():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)
    for m in list(bpy.data.materials):
        bpy.data.materials.remove(m)
    B.clear()


def build():
    clear()
    mats = make_materials()
    palace()
    kumari_ghar()
    taleju()
    maju_dega()
    kasthamandap()
    trailokya_mohan()
    garuda()
    narayan()
    shiva_parvati()
    jagannath()
    gopinath()
    kageshwor()
    kal_bhairab()
    taleju_bell()
    laxmi_narayan_sattal()
    white_shikhara()
    platforms()

    root = bpy.data.objects.new('ktm-durbar-square', None)
    bpy.context.scene.collection.objects.link(root)
    tris = 0
    for name in sorted(B):
        g = B[name]
        # triangulate here so the exported index order never depends on the exporter's n-gon split
        bmesh.ops.triangulate(g, faces=g.faces[:], quad_method='FIXED', ngon_method='EAR_CLIP')
        me = bpy.data.meshes.new(name)
        g.to_mesh(me)
        g.free()
        me.materials.append(mats[name])
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        ob.parent = root
        tris += sum(len(p.vertices) - 2 for p in me.polygons)
    B.clear()
    print(f'ktm-durbar-square: {tris} triangles')
    return tris


def export(path):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_apply=True,
                              use_selection=False, export_extras=False, export_cameras=False, export_lights=False)
    print(f'ktm-durbar-square: wrote {path}')


if __name__ == '__main__':
    build()
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if '--out' in argv:
        export(argv[argv.index('--out') + 1])
