"""Patan Durbar Square: Krishna Mandir, the temple row, the Taleju bell and the royal palace front.

Pure bpy, deterministic, no external assets. Blender frame: X = east, Y = north, Z = up, metres.
Origin = ground level at the anchor, the centroid of the Krishna Mandir footprint in
OpenStreetMap (way 240886614).

The square, the palace and the temples are all laid out on one grid that OpenStreetMap shows
turned 15 degrees clockwise from north. Everything below is authored in that square frame
(u = east across the square towards the palace, v = north along the temple row) and turned
into the Blender frame at the end, so rotationDeg stays 0. The glTF export (+Y up) maps
Blender +Y (north) to -Z, the world frame.

Positions come from the OpenStreetMap features of tiles x16_y12 and x16_y13. The Vishwanath
temple is not mapped there; it is placed from aerial imagery between Krishna Mandir and
Bhimsen. Every structure stands on its own plinth at a level chosen against the 12.5 m terrain
grid under it (LEVEL below, metres relative to the anchor ground), and every wall reaches
SKIRT below that so it never floats where the ground falls away.

Usage:
  Blender -b -P build.py                       # build the scene only
  Blender -b -P build.py -- --out model.glb    # build and export
  Blender -b -P build.py -- --layout out.json  # also write structure outlines (square frame)
"""
import json
import math
import os
import sys
from contextlib import contextmanager

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROT = math.radians(-15.0)    # square frame -> east/north
SKIRT = -3.2                 # bottom of every plinth and wall, relative to its own level

# ground level of each structure above the anchor ground, from the built terrain grid under it:
# max(mean + 0.2, max - 0.45) for the temples, so the lowest plinth tier takes up the slope; the
# palace wings sit at most 0.45 m below the highest point of the terrain along their west fronts
LEVEL = {
    'krishna': 0.05, 'char_narayan': 0.76, 'shikhara': 1.56, 'hari_shankar': 1.26, 'bell': 1.82,
    'chyasin': 1.78, 'vishwanath': -0.24, 'bhimsen': -0.94, 'small_temple': -0.92,
    'mani_mandap': -1.48, 'garuda': -0.16, 'yog_column': 0.51,
    'sundari': 0.6, 'mul': 0.5, 'taleju': -0.9, 'keshav': -1.25,
}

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
    'plaster_white': '#e8e2d6', 'rcc_grey': '#9a9790', 'marigold': '#f2a81d',
    'asphalt': '#3b3b3b', 'dust': '#b89f7e',
}
PAL.update(_palette())


def srgb(h, k=1.0):
    h = h.lstrip('#')
    c = [min(1.0, k * int(h[i:i + 2], 16) / 255.0) for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1.0,)


# name: (palette key, brightness factor, metallic, roughness, double sided)
MATS = {
    'gilt': ('marigold', 1.0, 0.35, 0.45, False),
    'gilt_dark': ('marigold', 0.7, 0.35, 0.5, False),
    'stone': ('dust', 0.48, 0.0, 0.9, False),          # the grey-brown sandstone of Krishna Mandir
    'stone_dark': ('dust', 0.32, 0.0, 0.9, False),
    'stone_grey': ('rcc_grey', 0.62, 0.0, 0.92, False),  # plinths, steps, pillars
    'brick': ('newari_brick', 1.0, 0.0, 0.85, False),
    'brick_dark': ('newari_brick', 0.72, 0.0, 0.85, False),
    'wood': ('old_wood', 1.0, 0.0, 0.75, False),
    'wood_dark': ('old_wood', 0.6, 0.0, 0.8, False),
    'tile': ('tile_roof', 1.0, 0.0, 0.8, False),
    'tile_dark': ('tile_roof', 0.7, 0.0, 0.8, False),
    'dark': ('asphalt', 0.55, 0.0, 0.7, False),
    'bronze': ('dust', 0.5, 0.3, 0.55, False),
    'plaster': ('plaster_white', 0.92, 0.0, 0.85, False),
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
# geometry buckets: one bmesh per material, one mesh per material at the end
# --------------------------------------------------------------------------

B = {}
LAYOUT = []   # (name, [(u, v)], level) in the square frame, for the terrain check


def bm(mat):
    if mat not in B:
        B[mat] = bmesh.new()
    return B[mat]


@contextmanager
def place(x, y, z=0.0, rz=0.0):
    """Author a part in local coordinates, then move everything it created to (x, y, z), turned rz.
    The part is built in its own buckets and appended to the outer ones afterwards: bmesh reuses
    freed vertex slots, so the outer buckets cannot be split by vertex index."""
    global B
    outer = B
    B = {}
    try:
        yield
    finally:
        inner, B = B, outer
    m = Matrix.Translation((x, y, z)) @ Matrix.Rotation(rz, 4, 'Z')
    for k in sorted(inner):
        g = inner[k]
        bmesh.ops.transform(g, matrix=m, verts=g.verts[:])
        me = bpy.data.meshes.new('part')
        g.to_mesh(me)
        g.free()
        bm(k).from_mesh(me)
        bpy.data.meshes.remove(me)


def M(x=0.0, y=0.0, z=0.0, rz=0.0, sx=1.0, sy=1.0, sz=1.0):
    return Matrix.Translation((x, y, z)) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Diagonal((sx, sy, sz, 1.0))


def box(mat, cx, cy, z0, w, d, h, rz=0.0):
    """Box w (local x) by d (local y), from z0 to z0+h, turned rz about its centre."""
    bmesh.ops.create_cube(bm(mat), size=1.0, matrix=M(cx, cy, z0 + h / 2, rz, w, d, h))


def cyl(mat, cx, cy, z0, r0, r1, h, segs=12, cap=True):
    bmesh.ops.create_cone(bm(mat), cap_ends=cap, cap_tris=False, segments=segs,
                          radius1=r0, radius2=r1, depth=h, matrix=M(cx, cy, z0 + h / 2))


def lathe(mat, prof, segs, cx=0.0, cy=0.0, cap_bottom=False, phase=0.0):
    """Surface of revolution of prof [(r, z), ...] bottom to top. A last r of 0 closes to a point."""
    rings = []
    for (r, z) in prof:
        if r <= 1e-6:
            rings.append(None)
            continue
        rings.append([(cx + r * math.cos(phase + 2 * math.pi * j / segs), cy + r * math.sin(phase + 2 * math.pi * j / segs), z)
                      for j in range(segs)])
    g = bm(mat)
    for i in range(len(prof) - 1):
        a, b_ = rings[i], rings[i + 1]
        for j in range(segs):
            k = (j + 1) % segs
            if a is None and b_ is None:
                continue
            if b_ is None:
                vs = [g.verts.new(a[j]), g.verts.new(a[k]), g.verts.new((cx, cy, prof[i + 1][1]))]
            elif a is None:
                vs = [g.verts.new((cx, cy, prof[i][1])), g.verts.new(b_[k]), g.verts.new(b_[j])]
            else:
                vs = [g.verts.new(a[j]), g.verts.new(a[k]), g.verts.new(b_[k]), g.verts.new(b_[j])]
            g.faces.new(vs)
    if cap_bottom and rings[0] is not None:
        g.faces.new([g.verts.new(v) for v in reversed(rings[0])])
    if rings[-1] is not None:
        g.faces.new([g.verts.new(v) for v in rings[-1]])


def loft(mat, rings, cap_bottom=True, cap_top=True):
    """Skin between closed rings of equal length (each a CCW list of (x, y, z)), bottom to top."""
    g = bm(mat)
    vr = [[g.verts.new(p) for p in r] for r in rings]
    n = len(rings[0])
    for a, b_ in zip(vr, vr[1:]):
        for j in range(n):
            k = (j + 1) % n
            g.faces.new([a[j], a[k], b_[k], b_[j]])
    if cap_bottom:
        g.faces.new(list(reversed(vr[0])))
    if cap_top:
        g.faces.new(vr[-1])


def ellipsoid(mat, c, r, segs=10, rings=6, rz=0.0):
    """Ellipsoid with semi-axes r = (rx, ry, rz) about centre c, turned rz about Z."""
    cr, sr = math.cos(rz), math.sin(rz)
    g = bm(mat)

    def P(i, j):
        t = math.pi * i / rings
        p = 2 * math.pi * j / segs
        x, y, z = r[0] * math.sin(t) * math.cos(p), r[1] * math.sin(t) * math.sin(p), -r[2] * math.cos(t)
        return (c[0] + x * cr - y * sr, c[1] + x * sr + y * cr, c[2] + z)

    bot = g.verts.new(P(0, 0))
    top = g.verts.new(P(rings, 0))
    grid = [[g.verts.new(P(i, j)) for j in range(segs)] for i in range(1, rings)]
    for j in range(segs):
        k = (j + 1) % segs
        g.faces.new([bot, grid[0][k], grid[0][j]])
        g.faces.new([grid[-1][j], grid[-1][k], top])
    for i in range(rings - 2):
        for j in range(segs):
            k = (j + 1) % segs
            g.faces.new([grid[i][j], grid[i][k], grid[i + 1][k], grid[i + 1][j]])


def prism(mat, poly, z0, z1, side=None, top=True):
    """Extrude a CCW polygon [(x, y)] from z0 to z1; side = material of the walls."""
    g = bm(mat)
    lo = [g.verts.new((x, y, z0)) for (x, y) in poly]
    hi = [g.verts.new((x, y, z1)) for (x, y) in poly]
    g.faces.new(list(reversed(lo)))
    if top:
        g.faces.new(hi)
    s = bm(side or mat)
    n = len(poly)
    for i in range(n):
        j = (i + 1) % n
        s.faces.new([s.verts.new(v.co) for v in (lo[i], lo[j], hi[j], hi[i])])


def ngon(apothem, n=8, cx=0.0, cy=0.0):
    """Regular polygon with flat sides facing the axes (n = 8: an octagon square to the frame)."""
    r = apothem / math.cos(math.pi / n)
    return [(cx + r * math.cos(math.pi / n + 2 * math.pi * i / n), cy + r * math.sin(math.pi / n + 2 * math.pi * i / n))
            for i in range(n)]


def frustum(mat, cx, cy, z0, w0, d0, w1, d1, h, rz=0.0, bottom=True):
    """Rectangular frustum (hipped roof shape): bottom w0 x d0, top w1 x d1 (0 = apex)."""
    c, s = math.cos(rz), math.sin(rz)

    def P(x, y, z):
        return (cx + x * c - y * s, cy + x * s + y * c, z)

    g = bm(mat)
    lo = [g.verts.new(P(sx * w0 / 2, sy * d0 / 2, z0)) for (sx, sy) in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    if w1 <= 1e-6 and d1 <= 1e-6:
        apex = g.verts.new(P(0, 0, z0 + h))
        for i in range(4):
            g.faces.new([lo[i], lo[(i + 1) % 4], apex])
    else:
        hi = [g.verts.new(P(sx * w1 / 2, sy * d1 / 2, z0 + h)) for (sx, sy) in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for i in range(4):
            g.faces.new([lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]])
        g.faces.new(hi)
    if bottom:
        g.faces.new(list(reversed(lo)))


def tube(mat, pts, r, segs=6):
    """Thin tube along a polyline."""
    g = bm(mat)
    rings = []
    for i, p in enumerate(pts):
        p = Vector(p)
        t = (Vector(pts[min(i + 1, len(pts) - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
        a = t.orthogonal().normalized()
        b_ = t.cross(a)
        rings.append([g.verts.new(p + r * (math.cos(2 * math.pi * k / segs) * a + math.sin(2 * math.pi * k / segs) * b_))
                      for k in range(segs)])
    for i in range(len(rings) - 1):
        for k in range(segs):
            m = (k + 1) % segs
            g.faces.new([rings[i][k], rings[i][m], rings[i + 1][m], rings[i + 1][k]])


def panel(mat, pts2d, frame, thick=0.08):
    """Flat panel from a 2D CCW outline (u right, v up) placed by frame = (origin, u_axis, v_axis, n_axis)."""
    o, u, v, n = (Vector(x) for x in frame)
    g = bm(mat)
    front = [g.verts.new(o + p[0] * u + p[1] * v + n * thick) for p in pts2d]
    back = [g.verts.new(o + p[0] * u + p[1] * v) for p in pts2d]
    g.faces.new(front)
    g.faces.new(list(reversed(back)))
    k = len(pts2d)
    for i in range(k):
        j = (i + 1) % k
        g.faces.new([back[i], back[j], front[j], front[i]])


def rect(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def face_frame(cx, cy, z0, a, half):
    """Frame on the outward face (normal at angle a) of a square of half-size half centred at cx, cy."""
    n = Vector((math.cos(a), math.sin(a), 0.0))
    u = Vector((-math.sin(a), math.cos(a), 0.0))
    return (Vector((cx, cy, z0)) + n * half, u, Vector((0.0, 0.0, 1.0)), n)


def shifted(fr, d):
    return (fr[0] + fr[3] * d, fr[1], fr[2], fr[3])


def faces4(hx, hy=None):
    """(angle, half-size along the normal, half-length along the face) of the four faces of a rectangle."""
    hy = hx if hy is None else hy
    return [(0.0, hx, hy), (math.pi / 2, hy, hx), (math.pi, hx, hy), (3 * math.pi / 2, hy, hx)]


def arch_outline(w, h, n=8):
    """Door outline: rectangle w wide with a semicircular head, total height h."""
    r = w / 2
    pts = [(-r, 0.0), (r, 0.0)]
    for i in range(n + 1):
        a = math.pi * i / n
        pts.append((r * math.cos(a), h - r + r * math.sin(a)))
    return pts


def spandrel(w, z_spring, z_top, rise, cusps=5, n=20):
    """Wall between two pillars above a cusped arch: CCW outline, the arch opening left out."""
    pts = [(-w / 2, z_top), (-w / 2, z_spring)]
    for i in range(1, n):
        t = i / n
        x = -w / 2 + w * t
        base = math.sin(math.pi * t) ** 0.8
        cusp = 0.12 * abs(math.sin(cusps * math.pi * t))
        pts.append((x, z_spring + rise * base * (1.0 - cusp)))
    pts += [(w / 2, z_spring), (w / 2, z_top)]
    return pts


def pinnacle(mat, x, y, z0, r, h, segs=10):
    """Gilt finial: drum, bulb, spike."""
    cyl(mat, x, y, z0, r, r, h * 0.2, segs)
    lathe(mat, [(r, z0 + h * 0.2), (r * 1.2, z0 + h * 0.35), (r * 0.95, z0 + h * 0.5), (r * 0.45, z0 + h * 0.58),
                (r * 0.6, z0 + h * 0.68), (r * 0.3, z0 + h * 0.8), (0.0, z0 + h)], segs, x, y)


def gajur(z, s=1.0, x=0.0, y=0.0):
    """Gilt pagoda finial: lotus drum, stacked bells, umbrella, spike."""
    prof = [(0.55, z), (0.62, z + 0.18), (0.42, z + 0.32), (0.52, z + 0.55), (0.3, z + 0.72), (0.4, z + 0.9),
            (0.22, z + 1.08), (0.3, z + 1.22), (0.12, z + 1.45), (0.16, z + 1.55), (0.0, z + 1.95)]
    lathe('gilt', [(r * s, z + (zz - z) * s) for (r, zz) in prof], 12, x, y)
    cyl('gilt_dark', x, y, z + 1.15 * s, 0.55 * s, 0.25 * s, 0.1 * s, 12)


def strut(mat, a, half, t, z_lo, out, z_hi, w=0.16, th=0.1):
    """Roof strut on the face at angle a, offset t along the face, from the wall at z_lo to `out` metres out at z_hi."""
    n = Vector((math.cos(a), math.sin(a), 0.0))
    u = Vector((-math.sin(a), math.cos(a), 0.0))
    p0 = n * half + u * t + Vector((0, 0, z_lo))
    p1 = n * (half + out) + u * t + Vector((0, 0, z_hi))
    d = p1 - p0
    g = bm(mat)
    side = u * (w / 2)
    nn = d.cross(u).normalized() * th
    vs = [g.verts.new(p) for p in (p0 - side, p0 + side, p0 + side + nn, p0 - side + nn,
                                    p1 - side, p1 + side, p1 + side + nn, p1 - side + nn)]
    for f in ((0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)):
        g.faces.new([vs[i] for i in f])


def hip_roof(z0, W, D, z1, w1, d1, fringe=False, mat='tile'):
    """Tiled hipped roof: sloped skin, hip rolls, eave board, dark soffit, optional gilt bell fringe."""
    frustum(mat, 0, 0, z0, W, D, w1, d1, z1 - z0, bottom=False)
    box('wood_dark', 0, 0, z0 - 0.22, W + 0.06, D + 0.06, 0.22)
    box('wood_dark', 0, 0, z0 - 0.28, W - 0.3, D - 0.3, 0.06)
    for (sx, sy) in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        tube('tile_dark', [(sx * W / 2, sy * D / 2, z0 + 0.06), (sx * w1 / 2, sy * d1 / 2, z1 + 0.04)], 0.1, 5)
    if fringe:
        for (a, h, l) in faces4(W / 2 - 0.12, D / 2 - 0.12):
            fr = face_frame(0, 0, z0 - 0.75, a, h)
            k = max(3, int(l * 2 / 0.6))
            for i in range(k):
                t = -l + 0.3 + (2 * l - 0.6) * i / max(1, k - 1)
                panel('gilt_dark', [(t - 0.06, 0.0), (t + 0.06, 0.0), (t + 0.08, 0.5), (t - 0.08, 0.5)], fr, 0.04)


def tier(w, d, z0, z1, W, D, zt, wt, dt, body='brick', struts=True, fringe=False, windows=True):
    """One pagoda stage: walls w x d from z0 to z1, a cornice, struts and the roof that springs from the wall top."""
    box(body, 0, 0, z0, w, d, z1 - z0)
    box('wood_dark', 0, 0, z1 - 0.55, w + 0.16, d + 0.16, 0.22)
    if windows:
        for (a, h, l) in faces4(w / 2, d / 2):
            fr = face_frame(0, 0, z1 - 1.75, a, h)
            ww = min(1.3, l * 0.6)
            panel('wood', [(-ww / 2 - 0.15, 0), (ww / 2 + 0.15, 0), (ww / 2 + 0.15, 1.05), (-ww / 2 - 0.15, 1.05)], fr, 0.06)
            panel('dark', [(-ww / 2, 0.12), (ww / 2, 0.12), (ww / 2, 0.93), (-ww / 2, 0.93)], shifted(fr, 0.06), 0.02)
    if struts:
        for (a, h, l) in faces4(w / 2, d / 2):
            E = (W / 2 if abs(math.cos(a)) > 0.5 else D / 2) - h
            k = max(2, int(2 * l / 1.0))
            for i in range(k + 1):
                t = -l + 0.25 + (2 * l - 0.5) * i / k
                strut('wood', a, h + 0.08, t, z1 - 1.5, E - 0.45, z1 - 0.12)
    hip_roof(z1, W, D, zt, wt, dt, fringe)


def door(fr, w, h, mat='wood'):
    panel(mat, [(-w / 2 - 0.22, 0), (w / 2 + 0.22, 0), (w / 2 + 0.22, h + 0.3), (-w / 2 - 0.22, h + 0.3)], fr, 0.08)
    panel('dark', [(-w / 2, 0.0), (w / 2, 0.0), (w / 2, h), (-w / 2, h)], shifted(fr, 0.08), 0.02)


def window(fr, x, y, w, h, frame='wood', inner='dark', ears=True):
    """Newar window: wooden frame with extended sill and lintel, dark lattice inside."""
    e = 0.3 if ears else 0.1
    panel(frame, [(x - w / 2 - e, y - 0.14), (x + w / 2 + e, y - 0.14), (x + w / 2 + e, y), (x - w / 2 - e, y)], fr, 0.1)
    panel(frame, [(x - w / 2 - e, y + h), (x + w / 2 + e, y + h), (x + w / 2 + e, y + h + 0.16), (x - w / 2 - e, y + h + 0.16)], fr, 0.1)
    panel(frame, [(x - w / 2 - 0.1, y), (x + w / 2 + 0.1, y), (x + w / 2 + 0.1, y + h), (x - w / 2 - 0.1, y + h)], fr, 0.05)
    panel(inner, [(x - w / 2 + 0.06, y + 0.06), (x + w / 2 - 0.06, y + 0.06), (x + w / 2 - 0.06, y + h - 0.06),
                  (x - w / 2 + 0.06, y + h - 0.06)], shifted(fr, 0.05), 0.02)


def steps(mat, x0, x1, y_half, z_lo, z_hi, n=None, axis='x'):
    """Flight rising from z_lo at x0 to z_hi at x1 (x1 < x0 or > x0), y_half wide each side, solid to SKIRT."""
    n = n or max(1, int(round((z_hi - z_lo) / 0.18)))
    run = (x1 - x0) / n
    for i in range(n):
        top = z_lo + (i + 1) * (z_hi - z_lo) / n
        cx = x0 + (i + 0.5) * run
        if axis == 'x':
            box(mat, cx, 0, SKIRT, abs(run) + 0.01, 2 * y_half, top - SKIRT)
        else:
            box(mat, 0, cx, SKIRT, 2 * y_half, abs(run) + 0.01, top - SKIRT)


def lion(x, y, z, face=0.0, s=1.0, mat='stone_dark'):
    """Seated stone guardian lion on its pedestal, facing angle `face`."""
    with place(x, y, z, face):
        box('stone_grey', 0, 0, 0, 0.9 * s, 0.7 * s, 0.75 * s)
        box('stone_grey', 0, 0, 0.75 * s, 1.0 * s, 0.8 * s, 0.1 * s)
        b = 0.85 * s
        ellipsoid(mat, (-0.1 * s, 0, b + 0.35 * s), (0.38 * s, 0.26 * s, 0.4 * s), 8, 5)
        ellipsoid(mat, (0.12 * s, 0, b + 0.82 * s), (0.25 * s, 0.25 * s, 0.24 * s), 8, 5)
        ellipsoid(mat, (0.3 * s, 0, b + 0.76 * s), (0.12 * s, 0.13 * s, 0.1 * s), 6, 4)
        for sy in (-1, 1):
            box(mat, 0.15 * s, sy * 0.13 * s, b, 0.14 * s, 0.12 * s, 0.55 * s)


def elephant(x, y, z, face=0.0, s=1.0):
    """Stone elephant with a rider pad on a pedestal, facing angle `face`."""
    with place(x, y, z, face):
        box('stone_grey', 0, 0, 0, 1.6 * s, 0.9 * s, 0.6 * s)
        b = 0.6 * s
        ellipsoid('stone_dark', (0, 0, b + 0.85 * s), (0.75 * s, 0.42 * s, 0.45 * s), 10, 6)
        ellipsoid('stone_dark', (0.65 * s, 0, b + 1.05 * s), (0.32 * s, 0.34 * s, 0.34 * s), 8, 5)
        tube('stone_dark', [(0.85 * s, 0, b + 0.95 * s), (0.98 * s, 0, b + 0.6 * s), (0.95 * s, 0, b + 0.2 * s)], 0.09 * s, 6)
        for (dx, dy) in ((0.45, 0.25), (0.45, -0.25), (-0.45, 0.25), (-0.45, -0.25)):
            box('stone_dark', dx * s, dy * s, b, 0.24 * s, 0.24 * s, 0.6 * s)
        box('brick_dark', -0.05 * s, 0, b + 1.25 * s, 0.7 * s, 0.6 * s, 0.12 * s)


# --------------------------------------------------------------------------
# Krishna Mandir (stone shikhara, 1637): the hero of the square
# --------------------------------------------------------------------------


def shikhara_tower(z0, w0, h, top_frac=0.46, bands=7, mat='stone', rz=0.0):
    """Curvilinear tower (rekha shikhara): a stepped cross-section with projections, swelling then
    curving in to the neck, with a ledge at every storey band. Returns (top z, top half-width)."""
    # cross-section: square with a central projection (ratha) and recessed corners on each side
    sec = []
    for k in range(4):
        a = k * math.pi / 2
        for (p, q) in ((0.88, -0.62), (1.0, -0.62), (1.0, -0.22), (1.1, -0.22), (1.1, 0.22), (1.0, 0.22), (1.0, 0.62),
                       (0.88, 0.62), (0.88, 0.88)):
            x, y = p, q
            sec.append((x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a)))
    c, s = math.cos(rz), math.sin(rz)
    sec = [(x * c - y * s, x * s + y * c) for (x, y) in sec]

    def width(t):
        return w0 / 2 * (1.0 - (1.0 - top_frac) * t ** 2.1) * (1.0 + 0.04 * math.sin(math.pi * t))

    rings = []
    for i in range(bands):
        for (dt, k) in ((0.0, 1.0), (0.06, 1.045), (0.12, 1.0)):
            t = (i + dt) / bands
            hw = width(t) * k
            rings.append([(x * hw, y * hw, z0 + h * t) for (x, y) in sec])
    hw = width(1.0)
    rings.append([(x * hw, y * hw, z0 + h) for (x, y) in sec])
    loft(mat, rings, cap_bottom=False)
    return z0 + h, hw


def amalaka(z, r, h, mat='stone', ribs=24):
    """Ribbed cushion stone that crowns a shikhara."""
    rings = []
    for (f, zz) in ((0.62, 0.0), (0.9, 0.18), (1.0, 0.5), (0.9, 0.82), (0.6, 1.0)):
        rings.append([((r * f) * (1.0 + 0.07 * math.cos(ribs * 2 * math.pi * j / 48)) * math.cos(2 * math.pi * j / 48),
                       (r * f) * (1.0 + 0.07 * math.cos(ribs * 2 * math.pi * j / 48)) * math.sin(2 * math.pi * j / 48),
                       z + h * zz) for j in range(48)])
    loft(mat, rings)


def kalasha(z, s=1.0, x=0.0, y=0.0):
    """Gilt crowning pot stack over the amalaka, with the spike."""
    prof = [(0.5, 0.0), (0.62, 0.12), (0.5, 0.3), (0.72, 0.45), (0.78, 0.62), (0.55, 0.85), (0.32, 0.95),
            (0.42, 1.1), (0.46, 1.25), (0.28, 1.42), (0.18, 1.5), (0.26, 1.62), (0.12, 1.85), (0.0, 2.25)]
    lathe('gilt', [(r * s, z + zz * s) for (r, zz) in prof], 14, x, y)


def chhatri_dome(x, y, z, r, mat='stone', fin=True):
    """Bell-shaped pavilion dome with a gilt finial."""
    lathe(mat, [(r * 1.05, z), (r * 1.0, z + 0.08 * r), (r * 0.98, z + 0.35 * r), (r * 0.82, z + 0.75 * r),
                (r * 0.5, z + 1.05 * r), (r * 0.25, z + 1.2 * r), (r * 0.12, z + 1.25 * r)], 12, x, y)
    if fin:
        pinnacle('gilt', x, y, z + 1.22 * r, 0.11 * r + 0.04, 0.9 * r)


def colonnade(half, z0, z1, n, mat='stone', col=0.22, arches=True, hy=None, skip_mid=False):
    """Pillars round a rectangle (half-sizes half, hy) with cusped-arch spandrels between them."""
    hy = half if hy is None else hy
    for (a, h, l) in faces4(half, hy):
        nrm = Vector((math.cos(a), math.sin(a), 0.0))
        u = Vector((-math.sin(a), math.cos(a), 0.0))
        bay = 2 * l / n
        for i in range(n + 1):
            p = nrm * h + u * (-l + bay * i)
            box(mat, p.x, p.y, z0, col, col, z1 - z0)
            box(mat, p.x, p.y, z0, col * 1.5, col * 1.5, 0.18)
            box(mat, p.x, p.y, z1 - 0.2, col * 1.6, col * 1.6, 0.2)
        if arches:
            fr = face_frame(0, 0, 0, a, h - 0.06)
            for i in range(n):
                xm = -l + bay * (i + 0.5)
                pts = [(xm + px, pz) for (px, pz) in spandrel(bay - col, z0 + (z1 - z0) * 0.58, z1, (z1 - z0) * 0.34)]
                panel(mat, pts, fr, 0.12)


def balustrade_ring(half, z, h=0.55, mat='stone', posts=10):
    for (a, hh, l) in faces4(half):
        fr = face_frame(0, 0, z, a, hh - 0.06)
        panel(mat, [(-l, 0), (l, 0), (l, h), (-l, h)], fr, 0.12)
        panel('stone_dark', [(-l + 0.05, h), (l - 0.05, h), (l - 0.05, h + 0.08), (-l + 0.05, h + 0.08)], shifted(fr, -0.02), 0.18)
        for i in range(posts):
            x = -l + (2 * l) * (i + 0.5) / posts
            panel('stone_dark', [(x - 0.25, 0.1), (x + 0.25, 0.1), (x + 0.25, h - 0.1), (x - 0.25, h - 0.1)], shifted(fr, 0.12), 0.02)


def krishna_mandir():
    """Three storeys of stone pavilions on a stepped plinth, crowned by the curvilinear shikhara.
    Faces east, towards the Garuda column and the palace."""
    # plinth: broad platform, carved middle tier, top tier
    box('stone_grey', 0, 0, SKIRT, 14.2, 14.3, 0.75 - SKIRT)
    box('stone_grey', 0, 0, 0.75, 14.5, 14.6, 0.14)
    box('stone', 0, 0, 0.89, 10.8, 10.8, 0.66)
    box('stone_dark', 0, 0, 1.0, 10.9, 10.9, 0.36)            # lattice band
    box('stone', 0, 0, 1.55, 9.4, 9.4, 0.55)
    box('stone_grey', 0, 0, 2.02, 9.6, 9.6, 0.08)
    # flights: up the platform on all four sides, and to the arcade on the east front
    for a in range(4):
        with place(0, 0, 0, a * math.pi / 2):
            n = 4
            for i in range(n):
                top = 0.89 * (i + 1) / n
                box('stone_grey', 7.1 + 0.3 * (n - i) - 0.15, 0, SKIRT, 0.3, 3.0, top - SKIRT)
    for i in range(7):
        top = 0.89 + (2.1 - 0.89) * (i + 1) / 7
        box('stone_grey', 4.7 + 0.28 * (7 - i) - 0.14, 0, 0.5, 0.28, 2.0, top - 0.5)
    for sy in (-1.45, 1.45):
        lion(6.15, sy, 0.89, 0.0, 0.85)
        lion(7.6, sy * 1.45, 0.0, 0.0, 0.95)
    # ground-floor arcade round the sanctum
    z0 = 2.1
    box('stone_dark', 0, 0, z0, 5.6, 5.6, 2.0)
    for (a, h, l) in faces4(2.8):
        door(face_frame(0, 0, z0, a, h), 1.0, 1.65)
    colonnade(4.1, z0, 4.1, 7)
    box('stone', 0, 0, 4.1, 8.8, 8.8, 0.3)
    box('stone_dark', 0, 0, 4.4, 9.5, 9.5, 0.12)
    box('stone', 0, 0, 4.52, 9.2, 9.2, 0.22)
    # first floor: gallery with balustrade, colonnade, corner and mid-face pavilions
    z1 = 4.74
    balustrade_ring(4.55, z1, 0.55)
    box('stone_dark', 0, 0, z1, 4.8, 4.8, 2.0)
    colonnade(3.85, z1, 6.6, 6, col=0.2)
    box('stone', 0, 0, 6.6, 8.2, 8.2, 0.25)
    box('stone_dark', 0, 0, 6.85, 8.7, 8.7, 0.1)
    box('stone', 0, 0, 6.95, 8.4, 8.4, 0.12)
    for (sx, sy) in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        box('stone', sx * 3.75, sy * 3.75, 6.6, 1.7, 1.7, 0.47)
        chhatri_dome(sx * 3.75, sy * 3.75, 7.07, 0.72)
    for k in range(4):
        a = k * math.pi / 2
        x, y = 3.85 * math.cos(a), 3.85 * math.sin(a)
        box('stone', x, y, 6.6, 1.5, 1.5, 0.47)
        chhatri_dome(x, y, 7.07, 0.62)
    # second floor
    z2 = 7.07
    box('stone_dark', 0, 0, z2, 3.6, 3.6, 2.0)
    colonnade(2.55, z2, 8.55, 4, col=0.18)
    box('stone', 0, 0, 8.55, 5.6, 5.6, 0.22)
    box('stone_dark', 0, 0, 8.77, 6.0, 6.0, 0.1)
    for (sx, sy) in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        box('stone', sx * 2.45, sy * 2.45, 8.55, 1.2, 1.2, 0.4)
        chhatri_dome(sx * 2.45, sy * 2.45, 8.95, 0.55)
    # shikhara with the four small towers (urushringa) on its faces
    z3 = 8.87
    for k in range(4):
        a = k * math.pi / 2
        with place(1.55 * math.cos(a), 1.55 * math.sin(a), 0, 0):
            zt, hw = shikhara_tower(z3, 1.35, 2.1, top_frac=0.45, bands=3)
            amalaka(zt, hw * 1.15, 0.22)
            pinnacle('gilt', 0, 0, zt + 0.2, 0.1, 0.55)
    zt, hw = shikhara_tower(z3, 3.5, 5.4, top_frac=0.5, bands=8)
    box('stone_dark', 0, 0, zt, 2 * hw * 0.98, 2 * hw * 0.98, 0.18)
    # gilt lions at the shoulder of the tower
    for (sx, sy) in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        ellipsoid('gilt_dark', (sx * hw * 0.9, sy * hw * 0.9, zt + 0.25), (0.16, 0.16, 0.24), 6, 4)
    lathe('stone', [(hw * 0.75, zt + 0.18), (hw * 0.62, zt + 0.32)], 16)
    amalaka(zt + 0.3, hw * 0.98, 0.5)
    lathe('stone_dark', [(hw * 0.55, zt + 0.8), (hw * 0.45, zt + 0.92)], 16)
    kalasha(zt + 0.9, 0.85)
    # banner pole on the crown
    cyl('gilt', 0.55, -0.55, zt + 0.7, 0.03, 0.025, 2.4, 6)
    g = bm('gilt')
    q = [(0.55, -0.55, zt + 3.05), (0.56, -0.56, zt + 2.6), (1.15, -0.6, zt + 2.85)]
    g.faces.new([g.verts.new(p) for p in q])
    g.faces.new([g.verts.new(p) for p in reversed(q)])
    return zt + 0.9 + 0.85 * 2.25


def garuda_column():
    """Kneeling gilt Garuda on a stone pillar, facing west towards Krishna Mandir, inside a wooden rail."""
    box('stone_grey', 0, 0, SKIRT, 1.3, 1.3, 0.5 - SKIRT)
    box('stone_grey', 0, 0, 0.5, 0.8, 0.8, 0.35)
    box('stone_grey', 0, 0, 0.85, 0.42, 0.42, 5.4)
    for z in (1.3, 3.2, 5.0):
        box('stone_dark', 0, 0, z, 0.46, 0.46, 0.12)
    lathe('stone_grey', [(0.28, 6.25), (0.45, 6.4), (0.62, 6.6), (0.55, 6.8), (0.62, 6.9), (0.6, 6.98)], 12, cap_bottom=True)
    z = 6.98
    with place(0, 0, z, math.pi):
        ellipsoid('gilt', (0.0, 0, 0.45), (0.3, 0.3, 0.45), 10, 6)
        ellipsoid('gilt', (0.12, 0, 1.0), (0.2, 0.2, 0.22), 8, 5)
        ellipsoid('gilt', (0.32, 0, 0.98), (0.12, 0.08, 0.06), 6, 4)       # beak
        box('gilt', 0.25, 0, 0.55, 0.2, 0.32, 0.3)                           # joined hands
        for sy in (-1, 1):
            g = bm('gilt')
            q = [(-0.05, sy * 0.2, 0.25), (-0.15, sy * 0.25, 1.1), (-0.35, sy * 0.7, 1.35), (-0.3, sy * 0.55, 0.45)]
            g.faces.new([g.verts.new(p) for p in q])
            g.faces.new([g.verts.new(p) for p in reversed(q)])
            ellipsoid('gilt', (0.05, sy * 0.22, 0.12), (0.3, 0.12, 0.12), 6, 4)
    # wooden rail round the column
    for (a, h, l) in faces4(1.9):
        fr = face_frame(0, 0, 0, a, h)
        for t in (-l, 0.0, l):
            p = fr[0] + fr[1] * t
            box('wood', p.x, p.y, 0.0, 0.12, 0.12, 0.85)
        p = fr[0]
        box('wood', p.x, p.y, 0.72, 0.1 if abs(math.cos(a)) > 0.5 else 2 * l, 2 * l if abs(math.cos(a)) > 0.5 else 0.1, 0.1)


def yog_narendra_column():
    """King Yoganarendra Malla kneeling under a cobra hood on a tall stone pillar, facing the palace (east)."""
    box('stone_grey', 0, 0, SKIRT, 1.6, 1.6, 0.4 - SKIRT)
    box('stone_grey', 0, 0, 0.4, 1.1, 1.1, 0.9)
    box('stone_dark', 0, 0, 1.3, 1.2, 1.2, 0.12)
    box('stone_grey', 0, 0, 1.42, 0.55, 0.55, 6.3)
    for z in (2.4, 4.6, 6.6):
        box('stone_dark', 0, 0, z, 0.6, 0.6, 0.12)
    lathe('stone_grey', [(0.3, 7.7), (0.52, 7.85), (0.7, 8.05), (0.62, 8.25), (0.7, 8.35), (0.68, 8.42)], 12, cap_bottom=True)
    z = 8.42
    box('gilt_dark', 0, 0, z, 1.0, 0.8, 0.12)
    ellipsoid('gilt', (0.05, 0, z + 0.55), (0.28, 0.32, 0.45), 10, 6)
    ellipsoid('gilt', (0.12, 0, z + 1.12), (0.18, 0.18, 0.2), 8, 5)
    box('gilt', 0.28, 0, z + 0.6, 0.18, 0.3, 0.25)
    # cobra hood rising behind the king, with a small bird on top
    tube('gilt_dark', [(-0.35, 0, z + 0.1), (-0.45, 0, z + 0.8), (-0.4, 0, z + 1.5)], 0.08, 6)
    fr = (Vector((-0.42, 0, z + 1.2)), Vector((0, 1, 0)), Vector((0, 0, 1)), Vector((1, 0, 0)))
    panel('gilt', [(0.55 * math.cos(math.pi * i / 10), 0.55 * math.sin(math.pi * i / 10)) for i in range(11)], fr, 0.08)
    ellipsoid('gilt', (-0.38, 0, z + 1.88), (0.14, 0.08, 0.1), 6, 4)


# --------------------------------------------------------------------------
# the temple row
# --------------------------------------------------------------------------


def stepped_plinth(sizes, mat='brick', top='stone_grey'):
    """Plinth tiers [(w, d, z_top)], the lowest down to SKIRT; each gets a stone coping."""
    z = SKIRT
    for (w, d, zt) in sizes:
        box(mat, 0, 0, z, w, d, zt - z - 0.1)
        box(top, 0, 0, zt - 0.1, w + 0.08, d + 0.08, 0.1)
        z = zt - 0.1


def posts_ring(half, z0, z1, spacing=0.95, hy=None):
    """Carved timber pillars round the ground-floor ambulatory, with the beam on top."""
    hy = half if hy is None else hy
    for (a, h, l) in faces4(half, hy):
        nrm = Vector((math.cos(a), math.sin(a), 0.0))
        u = Vector((-math.sin(a), math.cos(a), 0.0))
        k = max(2, int(round(2 * l / spacing)))
        for i in range(k):
            p = nrm * h + u * (-l + 2 * l * i / k)
            box('wood_dark', p.x, p.y, z0, 0.22, 0.22, z1 - z0)
            box('wood', p.x, p.y, z1 - 0.45, 0.34, 0.34, 0.18)
    for (a, h, l) in faces4(half, hy):
        fr = face_frame(0, 0, z1, a, h - 0.14)
        panel('wood', [(-l - 0.14, 0), (l + 0.14, 0), (l + 0.14, 0.4), (-l - 0.14, 0.4)], fr, 0.28)


def char_narayan():
    """Jagannarayan (Char Narayan) temple, 1565: two-tiered brick pagoda on a high stepped plinth, lions on the steps."""
    stepped_plinth([(11.2, 11.2, 0.45), (10.0, 10.0, 0.9), (8.8, 8.8, 1.35), (7.8, 7.8, 1.8)])
    for i in range(10):
        top = 1.8 * (i + 1) / 10
        box('stone_grey', 3.9 + 0.17 * (10 - i) - 0.085, 0, SKIRT, 0.17, 1.8, top - SKIRT)
    for (dx, dz) in ((4.35, 0.9), (5.0, 0.45)):
        for sy in (-1.25, 1.25):
            lion(dx, sy, dz, 0.0, 0.75)
    z0 = 1.8
    box('brick', 0, 0, z0, 5.4, 5.4, 3.8)
    for (a, h, l) in faces4(2.7):
        door(face_frame(0, 0, z0, a, h), 0.9, 1.8)
    posts_ring(3.5, z0, 5.2, 1.0)
    tier(5.4, 5.4, 5.2, 5.6, 10.6, 10.6, 7.6, 4.8, 4.8, struts=True, windows=False)
    tier(4.6, 4.6, 5.6, 9.6, 8.2, 8.2, 11.6, 0.7, 0.7, fringe=True)
    gajur(11.5, 1.0)


def hari_shankar():
    """Hari Shankar temple, 1704: three-tiered pagoda with a timber ambulatory and gilt bell fringes."""
    stepped_plinth([(9.7, 9.6, 0.5), (8.6, 8.5, 1.0), (7.5, 7.4, 1.4)])
    for i in range(8):
        top = 1.4 * (i + 1) / 8
        box('stone_grey', 3.75 + 0.18 * (8 - i) - 0.09, 0, SKIRT, 0.18, 1.6, top - SKIRT)
    for sy in (-1.0, 1.0):
        lion(4.4, sy, 0.5, 0.0, 0.6)
    z0 = 1.4
    box('brick', 0, 0, z0, 4.4, 4.4, 3.2)
    for (a, h, l) in faces4(2.2):
        door(face_frame(0, 0, z0, a, h), 0.8, 1.7)
    posts_ring(3.0, z0, 4.3, 0.85)
    tier(4.4, 4.4, 4.3, 4.6, 9.2, 9.2, 6.3, 4.4, 4.4, windows=False, fringe=True)
    tier(4.0, 4.0, 4.6, 8.3, 7.4, 7.4, 9.7, 3.4, 3.4, fringe=True)
    tier(3.2, 3.2, 8.3, 11.3, 5.8, 5.8, 13.1, 0.6, 0.6, fringe=True)
    gajur(13.0, 0.95)


def small_shikhara():
    """Small stone shikhara shrine in the row west of the Yoganarendra column."""
    box('stone_grey', 0, 0, SKIRT, 4.5, 4.2, 0.5 - SKIRT)
    box('stone_grey', 0, 0, 0.5, 3.5, 3.5, 0.3)
    box('stone', 0, 0, 0.8, 2.6, 2.6, 1.7)
    for (a, h, l) in faces4(1.3):
        panel('dark', arch_outline(0.75, 1.25), face_frame(0, 0, 0.9, a, h), 0.04)
    box('stone_dark', 0, 0, 2.5, 2.9, 2.9, 0.15)
    zt, hw = shikhara_tower(2.65, 2.4, 3.4, top_frac=0.42, bands=5)
    amalaka(zt, hw * 1.1, 0.3)
    kalasha(zt + 0.28, 0.42)


def taleju_bell():
    """The Taleju bell (1736): a bronze bell between two stone pillars on a walled stone base,
    with tiled shop booths at both ends. Long axis along v."""
    # stone base
    box('stone_grey', 0, 0, SKIRT, 5.0, 7.6, 0.3 - SKIRT)
    box('stone', 0, 0, 0.3, 4.4, 7.0, 1.95)
    box('stone_dark', 0, 0, 1.25, 4.5, 7.1, 0.12)
    box('stone_grey', 0, 0, 2.25, 4.7, 7.3, 0.18)
    for a in (0.0, math.pi):
        fr = face_frame(0, 0, 0.6, a, 2.2)
        panel('dark', arch_outline(0.55, 1.1), fr, 0.03)
        panel('wood', arch_outline(0.65, 1.2), shifted(fr, -0.02), 0.03)
    # booths at both ends
    for sy in (-1, 1):
        with place(0, sy * 5.0, 0, 0):
            box('brick', 0, 0, SKIRT, 4.6, 2.6, 2.5 - SKIRT)
            for a in (0.0, math.pi):
                fr = face_frame(0, 0, 0.05, a, 2.3)
                panel('wood_dark', [(-1.0, 0), (1.0, 0), (1.0, 2.0), (-1.0, 2.0)], fr, 0.05)
            fr = face_frame(0, 0, 0.05, sy * math.pi / 2, 1.3)
            panel('wood_dark', [(-1.7, 0), (1.7, 0), (1.7, 2.0), (-1.7, 2.0)], fr, 0.05)
            frustum('tile', 0, 0, 2.5, 5.2, 3.3, 3.6, 0.5, 0.75, bottom=False)
            box('wood_dark', 0, 0, 2.35, 5.25, 3.35, 0.15)
            box('wood_dark', 0, 0, 2.3, 5.0, 3.1, 0.06)
    # pillars, beam and the little roof with three pinnacles
    zb = 2.43
    for sy in (-1.25, 1.25):
        box('stone_grey', 0, sy, zb, 0.62, 0.62, 0.3)
        box('stone_grey', 0, sy, zb + 0.3, 0.48, 0.48, 2.5)
        box('stone_grey', 0, sy, zb + 2.8, 0.62, 0.62, 0.22)
    zr = zb + 3.02
    box('wood_dark', 0, 0, zr, 0.5, 3.4, 0.25)
    with place(0, 0, zr + 0.25, 0):
        frustum('tile', 0, 0, 0.0, 2.6, 4.4, 0.9, 2.6, 0.6, bottom=False)
        box('wood_dark', 0, 0, -0.18, 2.66, 4.46, 0.18)
        box('wood_dark', 0, 0, -0.22, 2.4, 4.2, 0.05)
        for (sx, sy) in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
            tube('tile_dark', [(sx * 1.3, sy * 2.2, 0.05), (sx * 1.65, sy * 2.6, 0.35)], 0.06, 5)
        for sy in (-0.8, 0.0, 0.8):
            pinnacle('gilt', 0, sy, 0.6, 0.12, 0.85)
    # the bell on its chains
    zt = zr - 0.05
    for sy in (-0.35, 0.35):
        tube('gilt_dark', [(0, sy * 2.2, zt), (0, sy * 0.4, zt - 0.6)], 0.025, 4)
    lathe('bronze', [(0.6, zt - 2.0), (0.62, zt - 1.92), (0.5, zt - 1.7), (0.4, zt - 1.25), (0.36, zt - 0.95),
                     (0.24, zt - 0.8), (0.0, zt - 0.72)], 16, cap_bottom=True)
    cyl('dark', 0, 0, zt - 2.0, 0.45, 0.4, 0.04, 12)


def chyasin_dega():
    """Chyasin Dega (1723): octagonal stone temple of Krishna, arcades on two floors under a bell dome."""
    prism('stone_grey', ngon(4.86), SKIRT, 0.6)
    prism('stone', ngon(4.3), 0.6, 1.05)
    prism('stone_dark', ngon(4.36), 0.7, 0.95)
    prism('stone', ngon(3.9), 1.05, 1.5)
    for i in range(6):
        top = 0.6 + 0.9 * (i + 1) / 6
        box('stone_grey', 4.5 - 0.22 * (i + 0.5), 0, 0.3, 0.23, 1.5, top - 0.3)
    for i in range(3):
        top = 0.6 * (i + 1) / 3
        box('stone_grey', 5.3 - 0.25 * (i + 0.5), 0, SKIRT, 0.26, 1.5, top - SKIRT)
    for sy in (-1.15, 1.15):
        lion(4.6, sy, 0.6, 0.0, 0.7)
    z0 = 1.5
    prism('stone_dark', ngon(2.1), z0, 4.0)
    for i in range(8):
        a = 2 * math.pi * i / 8
        panel('dark', arch_outline(0.8, 1.5), face_frame(0, 0, z0, a, 2.1), 0.03)
    oct_arcade(3.45, z0, 3.3, 2)
    prism('stone', ngon(3.75), 3.3, 3.6)
    prism('stone_dark', ngon(4.0), 3.6, 3.7)
    prism('stone', ngon(3.85), 3.7, 3.85)
    z1 = 3.85
    for i in range(8):
        a = 2 * math.pi * i / 8
        L = 2 * 3.75 * math.tan(math.pi / 8)
        fr = face_frame(0, 0, z1, a, 3.7)
        panel('stone', [(-L / 2, 0), (L / 2, 0), (L / 2, 0.5), (-L / 2, 0.5)], fr, 0.1)
    oct_arcade(2.95, z1, 5.4, 2, col=0.18)
    prism('stone', ngon(3.2), 5.4, 5.65)
    prism('stone_dark', ngon(3.4), 5.65, 5.75)
    z2 = 5.75
    prism('stone', ngon(2.35), z2, 6.9)
    for i in range(8):
        a = 2 * math.pi * i / 8
        panel('dark', arch_outline(0.55, 0.85), face_frame(0, 0, z2 + 0.1, a, 2.35), 0.03)
        r = 2.85 / math.cos(math.pi / 8)
        x, y = r * math.cos(a + math.pi / 8), r * math.sin(a + math.pi / 8)
        box('stone', x, y, z2, 0.7, 0.7, 0.75, a + math.pi / 8)
        chhatri_dome(x, y, z2 + 0.75, 0.42)
    prism('stone_dark', ngon(2.55), 6.9, 7.05)
    z3 = 7.05
    lathe('stone', [(2.3, z3), (2.25, z3 + 0.35), (2.15, z3 + 1.1), (1.85, z3 + 1.8), (1.35, z3 + 2.35), (0.8, z3 + 2.7),
                    (0.42, z3 + 2.85)], 24, phase=math.pi / 8)
    for k in range(8):
        a = 2 * math.pi * k / 8 + math.pi / 8
        tube('stone_dark', [(2.27 * math.cos(a), 2.27 * math.sin(a), z3 + 0.05), (2.18 * math.cos(a), 2.18 * math.sin(a), z3 + 1.1),
                            (1.88 * math.cos(a), 1.88 * math.sin(a), z3 + 1.8), (1.38 * math.cos(a), 1.38 * math.sin(a), z3 + 2.35),
                            (0.82 * math.cos(a), 0.82 * math.sin(a), z3 + 2.7)], 0.07, 4)
    amalaka(z3 + 2.8, 0.62, 0.35)
    kalasha(z3 + 3.12, 0.55)


def oct_arcade(apothem, z0, z1, per_side, col=0.22, mat='stone'):
    """Pillared octagonal arcade with cusped arches."""
    L = 2 * apothem * math.tan(math.pi / 8)
    for i in range(8):
        a = 2 * math.pi * i / 8
        fr = face_frame(0, 0, 0, a, apothem)
        bay = L / per_side
        for j in range(per_side + 1):
            p = fr[0] + fr[1] * (-L / 2 + bay * j)
            box(mat, p.x, p.y, z0, col, col, z1 - z0, a)
            box(mat, p.x, p.y, z1 - 0.18, col * 1.6, col * 1.6, 0.18, a)
        for j in range(per_side):
            xm = -L / 2 + bay * (j + 0.5)
            pts = [(xm + px, pz) for (px, pz) in spandrel(bay - col, z0 + (z1 - z0) * 0.6, z1, (z1 - z0) * 0.32)]
            panel(mat, pts, shifted(fr, -0.06), 0.12)


def vishwanath():
    """Vishwanath temple (1627): two-tiered Shiva pagoda on a stepped plinth, stone elephants at the east steps."""
    stepped_plinth([(9.4, 9.4, 0.55), (8.4, 8.4, 1.1)])
    for i in range(6):
        top = 1.1 * (i + 1) / 6
        box('stone_grey', 4.2 + 0.2 * (6 - i) - 0.1, 0, SKIRT, 0.2, 1.6, top - SKIRT)
    for sy in (-1.5, 1.5):
        elephant(4.6, sy, 0.0, 0.0, 0.9)
    z0 = 1.1
    box('brick', 0, 0, z0, 5.2, 5.2, 3.2)
    for (a, h, l) in faces4(2.6):
        door(face_frame(0, 0, z0, a, h), 0.85, 1.8)
    posts_ring(3.4, z0, 4.3, 0.9)
    tier(5.2, 5.2, 4.3, 4.7, 10.0, 10.0, 6.8, 4.4, 4.4, windows=False, fringe=True)
    tier(4.2, 4.2, 4.7, 8.6, 7.8, 7.8, 10.7, 0.6, 0.6, fringe=True)
    gajur(10.6, 1.0)


def bhimsen():
    """Bhimsen temple: three-roofed brick temple with a gilt balcony across the east front, a row of
    gilt finials on the top ridge."""
    box('stone_grey', 0, 0, SKIRT, 11.3, 11.4, 0.35 - SKIRT)
    z0 = 0.35
    w, d = 9.8, 9.2
    box('brick', 0, 0, z0, w, d, 5.6)
    box('stone_grey', 0, 0, z0, w + 0.12, d + 0.12, 0.3)
    box('wood_dark', 0, 0, z0 + 3.3, w + 0.14, d + 0.14, 0.2)
    for (a, h, l) in faces4(w / 2, d / 2):
        fr = face_frame(0, 0, z0 + 0.3, a, h)
        for t in (-l * 0.55, 0.0, l * 0.55):
            with_door = abs(t) < 1e-6 or a == 0.0
            if with_door:
                fr2 = (fr[0] + fr[1] * t, fr[1], fr[2], fr[3])
                door(fr2, 0.9, 1.9)
                panel('wood', arch_outline(1.5, 0.8), (fr2[0] + fr2[2] * 2.25, fr2[1], fr2[2], fr2[3]), 0.06)
            else:
                window(fr, t, 1.0, 0.9, 1.1)
        if a != 0.0:
            for t in (-l * 0.55, 0.0, l * 0.55):
                window(fr, t, 3.4, 1.0, 1.0)
    # gilt balcony across the east front of the first floor
    fr = face_frame(0, 0, z0 + 3.5, 0.0, w / 2)
    panel('gilt_dark', [(-3.6, 0), (3.6, 0), (3.6, 0.35), (-3.6, 0.35)], shifted(fr, 0.0), 0.6)
    panel('gilt_dark', [(-3.6, 0.35), (3.6, 0.35), (3.6, 1.35), (-3.6, 1.35)], shifted(fr, 0.45), 0.08)
    for i in range(9):
        x = -3.2 + 6.4 * i / 8
        panel('gilt', [(x - 0.28, 0.5), (x + 0.28, 0.5), (x + 0.28, 1.2), (x - 0.28, 1.2)], shifted(fr, 0.53), 0.03)
        panel('dark', [(x - 0.18, 0.6), (x + 0.18, 0.6), (x + 0.18, 1.1), (x - 0.18, 1.1)], shifted(fr, 0.56), 0.02)
    panel('gilt_dark', [(-3.7, 1.35), (3.7, 1.35), (3.7, 1.5), (-3.7, 1.5)], shifted(fr, 0.4), 0.18)
    z1 = z0 + 5.6
    hip_roof(z1, w + 2.4, d + 2.2, z1 + 1.6, 6.4, 5.6, fringe=True)
    for (a, h, l) in faces4(w / 2, d / 2):
        k = int(2 * l / 1.1)
        for i in range(k + 1):
            t = -l + 0.3 + (2 * l - 0.6) * i / k
            strut('wood', a, h + 0.08, t, z1 - 1.5, 0.95, z1 - 0.12)
    tier(6.2, 5.4, z1, z1 + 3.4, 8.8, 8.0, z1 + 4.6, 4.4, 3.6, fringe=True)
    zr = z1 + 3.4
    tier(4.2, 3.4, zr, zr + 2.2, 6.8, 6.0, zr + 3.7, 0.12, 3.0, fringe=True)
    for sy in (-1.1, 0.0, 1.1):
        gajur(zr + 3.65, 0.62, 0.0, sy)


def small_temple():
    """Small octagonal stone shrine between Vishwanath and Bhimsen."""
    prism('stone_grey', ngon(1.2), SKIRT, 0.35)
    prism('stone', ngon(0.95), 0.35, 1.9)
    panel('dark', arch_outline(0.5, 0.95), face_frame(0, 0, 0.45, 0.0, 0.95), 0.03)
    prism('stone_dark', ngon(1.08), 1.9, 2.02)
    lathe('stone', [(1.0, 2.02), (0.92, 2.4), (0.7, 2.9), (0.42, 3.3), (0.22, 3.5)], 8, phase=math.pi / 8)
    pinnacle('gilt', 0, 0, 3.45, 0.09, 0.6)


def mani_mandap():
    """Mani Mandap (1700): two open timber pavilions on a raised stone platform at the north end of the palace."""
    v0, v1 = 5.85, 22.7
    u0, u1 = 30.06, 37.08
    box('stone_grey', (u0 + u1) / 2, (v0 + v1) / 2, SKIRT, u1 - u0, v1 - v0, 1.25 - SKIRT)
    box('stone_grey', (u0 + u1) / 2, (v0 + v1) / 2, 1.25, u1 - u0 + 0.1, v1 - v0 + 0.1, 0.1)
    for i in range(7):
        top = 1.35 * (i + 1) / 7
        box('stone_grey', u0 - 0.28 * (7 - i) + 0.14, (v0 + v1) / 2, SKIRT, 0.28, 3.2, top - SKIRT)
    for (cv, dv) in ((9.56, 7.0), (18.61, 7.6)):
        with place((u0 + u1) / 2, cv, 1.35, 0):
            for (a, h, l) in faces4(3.0, dv / 2 - 0.4):
                fr = face_frame(0, 0, 0, a, h)
                for i in range(4):
                    p = fr[0] + fr[1] * (-l + 2 * l * i / 3)
                    box('wood_dark', p.x, p.y, 0, 0.26, 0.26, 2.6)
                    box('wood', p.x, p.y, 2.3, 0.44, 0.44, 0.2)
            box('wood', 0, 0, 2.6, 6.3, dv - 0.5, 0.35)
            box('wood_dark', 0, 0, 2.95, 6.6, dv - 0.2, 0.15)
            hip_roof(3.1, 7.6, dv + 0.8, 5.4, 0.3, 0.3)
            pinnacle('gilt', 0, 0, 5.3, 0.16, 1.1)


# --------------------------------------------------------------------------
# the royal palace (Sundari Chowk, Mul Chowk, the Taleju block, Keshav Narayan Chowk)
# --------------------------------------------------------------------------

STOREYS = (0.0, 3.2, 6.1)   # floor levels above the palace ground
EAVE = 8.6                  # wall top / eave level
RIDGE = 11.2


def ring_roof(x0, x1, y0, y1, ix0=None, ix1=None, iy0=None, iy1=None, z0=EAVE, z1=RIDGE, over=1.1, finials=0):
    """Tiled roof over a block (or round a courtyard when the inner rectangle is given), hips at the corners."""
    if ix0 is None:
        d = min(x1 - x0, y1 - y0)
        frustum('tile', (x0 + x1) / 2, (y0 + y1) / 2, z0, x1 - x0 + 2 * over, y1 - y0 + 2 * over,
                max(0.1, x1 - x0 - d), max(0.1, y1 - y0 - d), z1 - z0, bottom=False)
        box('wood_dark', (x0 + x1) / 2, (y0 + y1) / 2, z0 - 0.25, x1 - x0 + 2 * over + 0.05, y1 - y0 + 2 * over + 0.05, 0.25)
        box('wood_dark', (x0 + x1) / 2, (y0 + y1) / 2, z0 - 0.3, x1 - x0 + 2 * over - 0.3, y1 - y0 + 2 * over - 0.3, 0.05)
        r = ((x0 + x1) / 2 - max(0.05, (x1 - x0 - d) / 2), (x0 + x1) / 2 + max(0.05, (x1 - x0 - d) / 2),
             (y0 + y1) / 2 - max(0.05, (y1 - y0 - d) / 2), (y0 + y1) / 2 + max(0.05, (y1 - y0 - d) / 2))
        ridge = [(r[0], r[2]), (r[1], r[2]), (r[1], r[3]), (r[0], r[3])]
    else:
        g = bm('tile')
        o = [(x0 - over, y0 - over), (x1 + over, y0 - over), (x1 + over, y1 + over), (x0 - over, y1 + over)]
        ridge = [((x0 + ix0) / 2, (y0 + iy0) / 2), ((x1 + ix1) / 2, (y0 + iy0) / 2), ((x1 + ix1) / 2, (y1 + iy1) / 2),
                 ((x0 + ix0) / 2, (y1 + iy1) / 2)]
        io = 0.8
        inn = [(ix0 + io, iy0 + io), (ix1 - io, iy0 + io), (ix1 - io, iy1 - io), (ix0 + io, iy1 - io)]
        ov = [g.verts.new((x, y, z0)) for (x, y) in o]
        rv = [g.verts.new((x, y, z1)) for (x, y) in ridge]
        iv = [g.verts.new((x, y, z0)) for (x, y) in inn]
        for i in range(4):
            j = (i + 1) % 4
            g.faces.new([ov[i], ov[j], rv[j], rv[i]])
            g.faces.new([rv[i], rv[j], iv[j], iv[i]])
        # eave boards and soffits, outside and towards the courtyard
        s = bm('wood_dark')
        for (ring, zz, flip) in ((o, z0, False), (inn, z0, True)):
            lo = [s.verts.new((x, y, zz - 0.25)) for (x, y) in ring]
            hi = [s.verts.new((x, y, zz)) for (x, y) in ring]
            for i in range(4):
                j = (i + 1) % 4
                q = [lo[i], lo[j], hi[j], hi[i]]
                s.faces.new(list(reversed(q)) if flip else q)
        sv = [s.verts.new((x, y, z0 - 0.25)) for (x, y) in o]
        siv = [s.verts.new((x, y, z0 - 0.25)) for (x, y) in inn]
        for i in range(4):
            j = (i + 1) % 4
            s.faces.new([sv[j], sv[i], siv[i], siv[j]])
        for (a, b_) in zip(o, ridge):
            tube('tile_dark', [(a[0], a[1], z0 + 0.05), (b_[0], b_[1], z1 + 0.03)], 0.11, 5)
        for (a, b_) in zip(inn, ridge):
            tube('tile_dark', [(a[0], a[1], z0 + 0.05), (b_[0], b_[1], z1 + 0.03)], 0.11, 5)
    for i in range(4):
        a, b_ = ridge[i], ridge[(i + 1) % 4]
        if math.hypot(b_[0] - a[0], b_[1] - a[1]) > 0.3:
            tube('tile_dark', [(a[0], a[1], z1 + 0.05), (b_[0], b_[1], z1 + 0.05)], 0.14, 5)
    if finials:
        for i in range(4):
            a, b_ = ridge[i], ridge[(i + 1) % 4]
            L = math.hypot(b_[0] - a[0], b_[1] - a[1])
            k = int(L / finials)
            for j in range(1, k):
                t = j / k
                pinnacle('gilt', a[0] + (b_[0] - a[0]) * t, a[1] + (b_[1] - a[1]) * t, z1 + 0.1, 0.12, 0.9, 8)


def facade(p0, p1, z, n_out, bays=2.6, skip=(), tall=True, pent=True):
    """Palace facade along p0 -> p1 at ground z: plinth band, three storeys of Newar windows,
    floor cornices, eave struts and a pent roof over the first-floor windows. n_out = outward angle."""
    a = n_out
    nrm = Vector((math.cos(a), math.sin(a), 0.0))
    u = Vector((-math.sin(a), math.cos(a), 0.0))
    P0, P1 = Vector((p0[0], p0[1], 0)), Vector((p1[0], p1[1], 0))
    L = (P1 - P0).length
    d = (P1 - P0).normalized()
    sgn = 1.0 if d.dot(u) > 0 else -1.0
    mid = (P0 + P1) / 2
    fr = (Vector((mid.x, mid.y, z)), u, Vector((0, 0, 1)), nrm)
    # cornices at the floor lines and the base band
    panel('stone_grey', [(-L / 2, 0.0), (L / 2, 0.0), (L / 2, 0.5), (-L / 2, 0.5)], fr, 0.12)
    for (zz, hh) in ((STOREYS[1] - 0.2, 0.25), (STOREYS[2] - 0.15, 0.2), (EAVE - 0.6, 0.3)):
        panel('wood_dark', [(-L / 2, zz), (L / 2, zz), (L / 2, zz + hh), (-L / 2, zz + hh)], fr, 0.14)
    k = max(1, int(L / bays))
    for i in range(k):
        x = sgn * (-L / 2 + L * (i + 0.5) / k)
        if i in skip:
            continue
        window(fr, x, 0.9, 0.8, 1.4, 'wood', 'dark', ears=False)
        window(fr, x, STOREYS[1] + 0.7, 1.0, 1.35)
        if tall:
            window(fr, x, STOREYS[2] + 0.45, 1.5, 1.1, 'wood_dark', 'wood')
    # struts under the eave
    m = max(2, int(L / 1.25))
    for i in range(m + 1):
        t = -L / 2 + 0.2 + (L - 0.4) * i / m
        p0s = fr[0] + u * t + Vector((0, 0, EAVE - 1.55))
        p1s = fr[0] + u * t + nrm * 0.95 + Vector((0, 0, EAVE - 0.12))
        dd = p1s - p0s
        g = bm('wood')
        side = u * 0.08
        nn = dd.cross(u).normalized() * 0.08
        vs = [g.verts.new(p) for p in (p0s - side, p0s + side, p0s + side + nn, p0s - side + nn,
                                        p1s - side, p1s + side, p1s + side + nn, p1s - side + nn)]
        for f in ((0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)):
            g.faces.new([vs[j] for j in f])
    if pent:
        # narrow tiled pent roof above the first-floor windows
        g = bm('tile')
        q = [fr[0] + u * (-L / 2) + Vector((0, 0, STOREYS[2] + 0.05)), fr[0] + u * (L / 2) + Vector((0, 0, STOREYS[2] + 0.05)),
             fr[0] + u * (L / 2) + nrm * 0.9 + Vector((0, 0, STOREYS[2] - 0.35)),
             fr[0] + u * (-L / 2) + nrm * 0.9 + Vector((0, 0, STOREYS[2] - 0.35))]
        g.faces.new([g.verts.new(p) for p in reversed(q)])
        g.faces.new([g.verts.new(p) for p in q])


def walls_ring(x0, x1, y0, y1, ix0, ix1, iy0, iy1, z):
    """Brick wings round a courtyard, from SKIRT to the eave."""
    h = EAVE - SKIRT
    zz = z + SKIRT
    box('brick', (x0 + ix0) / 2, (y0 + y1) / 2, zz, ix0 - x0, y1 - y0, h)
    box('brick', (ix1 + x1) / 2, (y0 + y1) / 2, zz, x1 - ix1, y1 - y0, h)
    box('brick', (ix0 + ix1) / 2, (y0 + iy0) / 2, zz, ix1 - ix0, iy0 - y0, h)
    box('brick', (ix0 + ix1) / 2, (iy1 + y1) / 2, zz, ix1 - ix0, y1 - iy1, h)


def chowk(name, x0, x1, y0, y1, ix0, ix1, iy0, iy1, z, gates=(), finials=0, west=True):
    """One palace courtyard block: brick wings, windows on all outer and courtyard faces, ring roof."""
    walls_ring(x0, x1, y0, y1, ix0, ix1, iy0, iy1, z)
    with place(0, 0, z, 0):
        if west:
            facade((x0, y0), (x0, y1), 0.0, math.pi, skip=gates)
        facade((x1, y0), (x1, y1), 0.0, 0.0, pent=False)
        facade((x0, y0), (x1, y0), 0.0, -math.pi / 2, pent=False)
        facade((x0, y1), (x1, y1), 0.0, math.pi / 2, pent=False)
        facade((ix0, iy0), (ix0, iy1), 0.0, 0.0, pent=True)
        facade((ix1, iy0), (ix1, iy1), 0.0, math.pi, pent=True)
        facade((ix0, iy0), (ix1, iy0), 0.0, math.pi / 2, pent=True)
        facade((ix0, iy1), (ix1, iy1), 0.0, -math.pi / 2, pent=True)
        ring_roof(x0, x1, y0, y1, ix0, ix1, iy0, iy1, finials=finials)
    LAYOUT.append((name, rect(x0, y0, x1, y1), z))


def palace_gate(u, v, z, gilt=False, w=1.6, h=2.6):
    """Gate in the west facade: carved frame (gilt for the Golden Gate) under a torana, lions either side."""
    fr = (Vector((u, v, z)), Vector((0, -1, 0)), Vector((0, 0, 1)), Vector((-1, 0, 0)))
    m = 'gilt' if gilt else 'wood'
    panel(m, [(-w / 2 - 0.45, 0), (w / 2 + 0.45, 0), (w / 2 + 0.45, h + 0.35), (-w / 2 - 0.45, h + 0.35)], fr, 0.16)
    panel('wood_dark' if gilt else 'dark', [(-w / 2, 0), (w / 2, 0), (w / 2, h), (-w / 2, h)], shifted(fr, 0.16), 0.03)
    if gilt:
        # studded leaves, the carved jambs and the torana with its figures
        panel('gilt_dark', [(-0.04, 0), (0.04, 0), (0.04, h), (-0.04, h)], shifted(fr, 0.19), 0.03)
        for i in range(6):
            for j in range(8):
                x = -w / 2 + w * (i + 0.5) / 6
                y = 0.2 + (h - 0.4) * j / 7
                panel('gilt', [(x - 0.05, y - 0.05), (x + 0.05, y - 0.05), (x + 0.05, y + 0.05), (x - 0.05, y + 0.05)],
                      shifted(fr, 0.19), 0.04)
        for s in (-1, 1):
            panel('gilt_dark', [(s * (w / 2 + 0.1) - 0.12, 0), (s * (w / 2 + 0.1) + 0.12, 0), (s * (w / 2 + 0.1) + 0.12, h),
                                (s * (w / 2 + 0.1) - 0.12, h)], shifted(fr, 0.16), 0.05)
    panel('gilt' if gilt else 'wood', [(-w / 2 - 0.6, h + 0.35), (w / 2 + 0.6, h + 0.35)] +
          [((w / 2 + 0.6) * math.cos(math.pi * i / 10), h + 0.35 + 1.25 * math.sin(math.pi * i / 10)) for i in range(1, 10)],
          fr, 0.2)
    if gilt:
        panel('gilt_dark', [(-w / 2 - 0.25, h + 0.45), (w / 2 + 0.25, h + 0.45)] +
              [((w / 2 + 0.25) * math.cos(math.pi * i / 10), h + 0.45 + 0.9 * math.sin(math.pi * i / 10)) for i in range(1, 10)],
              shifted(fr, 0.2), 0.03)
        for x in (-0.55, 0.0, 0.55):
            ellipsoid('gilt', (u - 0.47, v - x, z + h + 0.75 + (0.15 if x == 0.0 else 0.0)), (0.08, 0.16, 0.24), 6, 4)
        pinnacle('gilt', u - 0.1, v, z + h + 1.55, 0.1, 0.6)
    for s in (-1, 1):
        lion(u - 1.9, v + s * (w / 2 + 0.9), z, math.pi, 0.75)


def palace():
    # Sundari Chowk (south) and Mul Chowk
    zs, zm, zt, zk = LEVEL['sundari'], LEVEL['mul'], LEVEL['taleju'], LEVEL['keshav']
    chowk('sundari_chowk', 29.6, 53.8, -103.0, -80.0, 36.0, 47.5, -96.5, -86.5, zs, finials=5.0)
    chowk('mul_chowk', 29.6, 61.8, -80.0, -46.0, 37.0, 54.5, -73.0, -53.0, zm, gates=(6,), finials=4.5)
    palace_gate(29.6 - 0.02, -80.0 + 34.0 * 6.5 / 13, zm, False, 1.5, 2.4)
    # the little gilt Bidya temple in the middle of Mul Chowk
    with place(45.75, -63.0, zm, 0):
        box('stone_grey', 0, 0, SKIRT, 3.2, 3.2, 0.5 - SKIRT)
        box('gilt_dark', 0, 0, 0.5, 2.0, 2.0, 1.9)
        hip_roof(2.4, 3.2, 3.2, 3.4, 0.2, 0.2, mat='gilt')
        pinnacle('gilt', 0, 0, 3.3, 0.12, 0.9)
    # Taleju block with the tall three-roofed Taleju temple rising from it
    x0, x1, y0, y1 = 27.6, 46.0, -46.0, -29.5
    box('brick', (x0 + x1) / 2, (y0 + y1) / 2, zt + SKIRT, x1 - x0, y1 - y0, EAVE - SKIRT)
    with place(0, 0, zt, 0):
        facade((x0, y0), (x0, y1), 0.0, math.pi, skip=(3,))
        facade((x1, y0), (x1, y1), 0.0, 0.0, pent=False)
        facade((x0, y0), (x1, y0), 0.0, -math.pi / 2, pent=False)
        ring_roof(x0, x1, y0, y1, z0=EAVE, z1=RIDGE)
    palace_gate(x0 - 0.02, y0 + (y1 - y0) * 3.5 / 6, zt, False, 1.4, 2.4)
    LAYOUT.append(('taleju_block', rect(x0, y0, x1, y1), zt))
    with place(36.8, -37.8, zt, 0):
        box('brick', 0, 0, EAVE - 1.0, 9.0, 9.0, 13.2 - EAVE + 1.0)
        box('wood_dark', 0, 0, 10.9, 9.15, 9.15, 0.25)
        for (a, h, l) in faces4(4.5):
            fr = face_frame(0, 0, 0, a, h)
            for t in (-2.6, 0.0, 2.6):
                window(fr, t, 11.4, 1.1, 1.0)
            if a == math.pi:
                panel('gilt', [(-0.9, 11.25), (0.9, 11.25), (0.9, 12.55), (-0.9, 12.55)], fr, 0.05)
        tier(9.0, 9.0, 12.0, 13.4, 13.4, 13.4, 15.2, 7.0, 7.0, windows=False, fringe=True)
        tier(6.8, 6.8, 13.4, 17.0, 10.6, 10.6, 18.7, 5.0, 5.0, fringe=True)
        tier(4.8, 4.8, 17.0, 19.9, 8.2, 8.2, 22.0, 0.6, 0.6, fringe=True)
        gajur(21.9, 1.25)
    # the slender octagonal tower north of it
    with place(42.8, -27.4, zt, 0):
        prism('brick', ngon(2.4), EAVE - 1.0, 12.4)
        box('wood_dark', 0, 0, 12.0, 5.0, 5.0, 0.2)
        oct_roof(12.4, 3.9, 13.8, 1.9)
        prism('brick', ngon(1.75), 12.4, 15.4)
        oct_roof(15.4, 3.1, 16.6, 1.3)
        prism('brick', ngon(1.2), 15.4, 17.5)
        oct_roof(17.5, 2.3, 19.0, 0.05)
        gajur(18.9, 0.8)
    box('brick', 42.85, -27.3, zt + SKIRT, 8.9, 3.9, EAVE - SKIRT)
    with place(0, 0, zt, 0):
        ring_roof(38.4, 47.3, -29.3, -25.3, z0=EAVE, z1=RIDGE - 0.8)
    # Keshav Narayan Chowk (the museum) with the Golden Gate and the golden window above it
    chowk('keshav_narayan_chowk', 27.8, 55.7, -26.6, 4.7, 35.0, 48.5, -19.5, -2.5, zk, gates=(5, 6))
    gv = -26.6 + 31.3 * 6 / 12
    palace_gate(27.8 - 0.02, gv, zk, True, 1.9, 2.8)
    fr = (Vector((27.8 - 0.02, gv, zk)), Vector((0, -1, 0)), Vector((0, 0, 1)), Vector((-1, 0, 0)))
    panel('gilt', [(-1.3, STOREYS[1] + 1.15), (1.3, STOREYS[1] + 1.15), (1.3, STOREYS[1] + 2.75), (-1.3, STOREYS[1] + 2.75)], fr, 0.25)
    panel('gilt_dark', [(-1.0, STOREYS[1] + 1.3), (1.0, STOREYS[1] + 1.3), (1.0, STOREYS[1] + 2.5), (-1.0, STOREYS[1] + 2.5)],
          shifted(fr, 0.25), 0.03)
    for i in range(4):
        for j in range(3):
            x, y = -0.75 + 0.5 * i, STOREYS[1] + 1.5 + 0.38 * j
            panel('dark', [(x - 0.16, y - 0.13), (x + 0.16, y - 0.13), (x + 0.16, y + 0.13), (x - 0.16, y + 0.13)],
                  shifted(fr, 0.28), 0.02)
    # brick platform (dabali) along the palace front
    for (y0_, y1_, x_, z_) in ((-103.0, -80.0, 29.6, zs), (-80.0, -46.0, 29.6, zm), (-46.0, -29.5, 27.6, zt), (-26.6, 4.7, 27.8, zk)):
        box('brick_dark', x_ - 0.7, (y0_ + y1_) / 2, z_ + SKIRT, 1.4, y1_ - y0_, 0.45 - SKIRT)
        box('stone_grey', x_ - 0.7, (y0_ + y1_) / 2, z_ + 0.45, 1.5, y1_ - y0_, 0.08)


def oct_roof(z0, a0, z1, a1):
    """Octagonal tiled roof from apothem a0 at the eave z0 to a1 at z1, with eave board and struts."""
    lo, hi = ngon(a0), ngon(max(a1, 0.05))
    loft('tile', [[(x, y, z0) for (x, y) in lo], [(x, y, z1) for (x, y) in hi]], cap_bottom=False)
    prism('wood_dark', ngon(a0 + 0.03), z0 - 0.22, z0, top=False)
    prism('wood_dark', ngon(a0 - 0.2), z0 - 0.27, z0 - 0.22)


# --------------------------------------------------------------------------
# assemble
# --------------------------------------------------------------------------

# (name, centre u, v, turn, builder)
TEMPLES = [
    ('krishna', 0.0, 0.0, 0.0, krishna_mandir),
    ('garuda', 9.98, -0.15, 0.0, garuda_column),
    ('char_narayan', -0.94, -20.29, math.radians(6.2), char_narayan),
    ('shikhara', 1.52, -34.52, 0.0, small_shikhara),
    ('yog_column', 14.44, -33.93, 0.0, yog_narendra_column),
    ('hari_shankar', 11.07, -44.4, math.radians(-0.6), hari_shankar),
    ('bell', 11.28, -63.98, math.radians(-2.0), taleju_bell),
    ('chyasin', 10.78, -78.37, 0.0, chyasin_dega),
    ('vishwanath', 9.1, 15.8, 0.0, vishwanath),
    ('bhimsen', 13.6, 32.35, math.radians(-0.7), bhimsen),
    ('small_temple', 17.56, 23.05, 0.0, small_temple),
]


def clear():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)
    for m in list(bpy.data.materials):
        bpy.data.materials.remove(m)
    B.clear()
    LAYOUT.clear()


def build():
    clear()
    mats = make_materials()
    for (name, u, v, rz, fn) in TEMPLES:
        with place(u, v, LEVEL[name], rz):
            fn()
        LAYOUT.append((name, [(u, v)], LEVEL[name]))
    with place(0, 0, LEVEL['mani_mandap'], 0):
        mani_mandap()
    palace()

    root = bpy.data.objects.new('patan-durbar-square', None)
    bpy.context.scene.collection.objects.link(root)
    tris = 0
    turn = Matrix.Rotation(ROT, 3, 'Z')
    for name in sorted(B):
        g = B[name]
        bmesh.ops.rotate(g, cent=(0.0, 0.0, 0.0), matrix=turn, verts=g.verts[:])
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
    print(f'patan-durbar-square: {tris} triangles')
    return tris


def export(path):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_apply=True,
                              use_selection=False, export_extras=False, export_cameras=False, export_lights=False)
    print(f'patan-durbar-square: wrote {path}')


if __name__ == '__main__':
    build()
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if '--layout' in argv:
        with open(argv[argv.index('--layout') + 1], 'w') as f:
            json.dump([{'name': n, 'poly': p, 'level': t} for (n, p, t) in LAYOUT], f)
    if '--out' in argv:
        export(argv[argv.index('--out') + 1])
