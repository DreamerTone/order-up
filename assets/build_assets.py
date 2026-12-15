"""Builds every 3D asset for Order Up! in Blender and exports one .glb per asset.

Run inside Blender (the MCP bridge does: exec(open(path).read())). Works in its own scene "OrderUpAssets",
so the user's scenes are never touched. Units: 1 = 1 m, Z up (glTF export converts to Y up).
Style: chunky low-poly with small bevels, flat colours from one palette. Characters keep separate named parts
(torso, head, armL/armR, legL/legR, hat) so the game can animate them; recolourable materials are named
Shirt/Pants/Skin/Hair/Accent.
"""
import bpy
import math
import os

OUT = r"D:\GameDevAI\OrderUp\assets\models"
os.makedirs(OUT, exist_ok=True)

PALETTE = {
    'cream': (0.96, 0.90, 0.80), 'wood': (0.55, 0.35, 0.20), 'woodDark': (0.33, 0.20, 0.12), 'woodLight': (0.78, 0.58, 0.38),
    'steel': (0.72, 0.75, 0.78), 'steelDark': (0.35, 0.37, 0.40), 'black': (0.08, 0.08, 0.09), 'red': (0.83, 0.20, 0.18),
    'teal': (0.12, 0.55, 0.55), 'mint': (0.62, 0.86, 0.78), 'white': (0.95, 0.95, 0.93), 'yellow': (0.98, 0.78, 0.20),
    'orange': (0.95, 0.50, 0.15), 'green': (0.35, 0.68, 0.25), 'greenDark': (0.18, 0.45, 0.18), 'tomato': (0.90, 0.18, 0.12),
    'bun': (0.88, 0.60, 0.28), 'bunTop': (0.80, 0.48, 0.18), 'meatRaw': (0.85, 0.38, 0.40), 'meatCooked': (0.42, 0.24, 0.14),
    'burnt': (0.12, 0.09, 0.08), 'cheese': (1.0, 0.80, 0.18), 'potato': (0.80, 0.65, 0.40), 'fries': (1.0, 0.82, 0.35),
    'pasta': (0.98, 0.88, 0.55), 'fishRaw': (0.75, 0.78, 0.82), 'fishFried': (0.85, 0.58, 0.25), 'sauce': (0.75, 0.12, 0.08),
    'skin': (0.93, 0.74, 0.60), 'glass': (0.70, 0.88, 0.95), 'fire': (1.0, 0.45, 0.10), 'soda': (0.35, 0.12, 0.08),
    'dough': (0.96, 0.86, 0.66), 'pizzaBaked': (0.90, 0.60, 0.25), 'gold': (1.0, 0.76, 0.25), 'plant': (0.25, 0.58, 0.30),
    'pot': (0.20, 0.22, 0.25), 'water': (0.45, 0.70, 0.85), 'dirt': (0.55, 0.45, 0.30), 'soup': (0.85, 0.30, 0.15),
    # recolourable character materials (the game tints these per person)
    'Shirt': (0.95, 0.95, 0.93), 'Pants': (0.20, 0.22, 0.30), 'Skin': (0.93, 0.74, 0.60), 'Hair': (0.30, 0.18, 0.10), 'Accent': (0.83, 0.20, 0.18),
}
_mats = {}


def mat(name, color=None, rough=0.6, metal=0.0, emit=0.0):
    key = name
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    c = color or PALETTE.get(name, (1, 0, 1))
    bsdf.inputs['Base Color'].default_value = (*c, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if emit > 0:
        bsdf.inputs['Emission Color'].default_value = (*c, 1)
        bsdf.inputs['Emission Strength'].default_value = emit
    if name == 'glass':
        bsdf.inputs['Alpha'].default_value = 0.45
    m.name = name  # exported material name = palette key (the game recolours by name)
    _mats[key] = m
    return m


SCENE = bpy.data.scenes.get('OrderUpAssets') or bpy.data.scenes.new('OrderUpAssets')
bpy.context.window.scene = SCENE
for o in list(SCENE.objects):
    bpy.data.objects.remove(o, do_unlink=True)


def link(o):
    SCENE.collection.objects.link(o)
    return o


def mesh_obj(name, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    return link(bpy.data.objects.new(name, me))


def finish(o, m, bevel=0.02, segs=2, smooth=False):
    o.data.materials.append(m if not isinstance(m, str) else mat(m))
    if bevel > 0:
        b = o.modifiers.new('bevel', 'BEVEL')
        b.width = bevel
        b.segments = segs
        b.limit_method = 'ANGLE'
    if smooth:
        for p in o.data.polygons:
            p.use_smooth = True
    return o


def box(name, size, loc, m, bevel=0.02, rot=(0, 0, 0)):
    sx, sy, sz = (s / 2 for s in size)
    v = [(-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz), (-sx, -sy, sz), (sx, -sy, sz), (sx, sy, sz), (-sx, sy, sz)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    o = mesh_obj(name, v, f)
    o.location = loc
    o.rotation_euler = rot
    return finish(o, m, min(bevel, min(size) * 0.45))


def cyl(name, r, h, loc, m, n=16, bevel=0.015, r2=None, rot=(0, 0, 0), smooth=True):
    r2 = r if r2 is None else r2
    v, f = [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        v.append((r * math.cos(a), r * math.sin(a), -h / 2))
    for i in range(n):
        a = 2 * math.pi * i / n
        v.append((r2 * math.cos(a), r2 * math.sin(a), h / 2))
    f.append(tuple(reversed(range(n))))
    f.append(tuple(range(n, 2 * n)))
    for i in range(n):
        j = (i + 1) % n
        f.append((i, j, n + j, n + i))
    o = mesh_obj(name, v, f)
    o.location = loc
    o.rotation_euler = rot
    finish(o, m, min(bevel, h * 0.4, r * 0.4) if bevel else 0)
    if smooth:
        for p in o.data.polygons[2:]:
            p.use_smooth = True
    return o


def sphere(name, r, loc, m, scale=(1, 1, 1), seg=12, rings=8):
    v, f = [], []
    for i in range(rings + 1):
        th = math.pi * i / rings
        for j in range(seg):
            ph = 2 * math.pi * j / seg
            v.append((r * math.sin(th) * math.cos(ph), r * math.sin(th) * math.sin(ph), r * math.cos(th)))
    for i in range(rings):
        for j in range(seg):
            a = i * seg + j
            b = i * seg + (j + 1) % seg
            f.append((a, b, b + seg, a + seg))
    o = mesh_obj(name, v, f)
    o.location = loc
    o.scale = scale
    finish(o, m, 0, smooth=True)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def group(name, parts, join=True):
    """One exported asset: joined into a single mesh (props) or kept as named children of an empty (characters)."""
    if join:
        bpy.ops.object.select_all(action='DESELECT')
        for p in parts:
            p.select_set(True)
            bpy.context.view_layer.objects.active = p
            for mod in list(p.modifiers):
                bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.context.view_layer.objects.active = parts[0]
        bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active
        o.name = name
        o.data.name = name
        return [o]
    root = link(bpy.data.objects.new(name, None))
    for p in parts:
        p.parent = root
    return [root] + parts


def export(name, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + '.glb'), use_selection=True, export_format='GLB',
                              export_apply=True, export_yup=True, export_materials='EXPORT', use_active_scene=True)
    for o in objs:
        bpy.data.objects.remove(o, do_unlink=True)


ASSETS = {}


def asset(fn):
    ASSETS[fn.__name__] = fn
    return fn


# ------------------------------------------------------------------ characters

def person(name, hat):
    """Rig-free character: every limb is its own node, pivots at the joint (shoulder/hip/neck)."""
    p = []
    legL = box('legL', (0.16, 0.18, 0.42), (0, 0, 0), 'Pants', 0.04)
    legR = box('legR', (0.16, 0.18, 0.42), (0, 0, 0), 'Pants', 0.04)
    for leg, x in ((legL, 0.1), (legR, -0.1)):
        me = leg.data
        for v in me.vertices:
            v.co.z -= 0.21  # pivot at the hip
        leg.location = (0, x, 0.46)
        shoe = box(leg.name + '_shoe', (0.24, 0.18, 0.08), (0.04, x, 0.04), 'black', 0.03)
        p.append(shoe)
    torso = box('torso', (0.32, 0.46, 0.5), (0, 0, 0.72), 'Shirt', 0.08)
    apron = box('apron', (0.02, 0.36, 0.4), (0.17, 0, 0.66), 'Accent', 0.01) if hat else None
    head = sphere('head', 0.2, (0, 0, 0), 'Skin', (1, 1, 1.05))
    for v in head.data.vertices:
        v.co.z += 0.2
    head.location = (0, 0, 0.97)
    eyeL = sphere('eyeL', 0.028, (0.185, 0.07, 1.2), 'black')
    eyeR = sphere('eyeR', 0.028, (0.185, -0.07, 1.2), 'black')
    nose = sphere('nose', 0.035, (0.2, 0, 1.14), 'Skin')
    hair = sphere('hair', 0.205, (-0.02, 0, 1.2), 'Hair', (1, 1.02, 0.75))
    head_parts = [eyeL, eyeR, nose, hair]
    if hat:
        band = cyl('hatband', 0.17, 0.12, (0, 0, 1.38), 'white', 18, 0.02)
        puff = sphere('hatpuff', 0.2, (0, 0, 1.52), 'white', (1, 1, 0.7))
        head_parts += [band, puff]
    arms = []
    for nm, y in (('armL', 0.28), ('armR', -0.28)):
        a = box(nm, (0.13, 0.13, 0.42), (0, 0, 0), 'Shirt', 0.05)
        for v in a.data.vertices:
            v.co.z -= 0.19
        hand = sphere(nm + '_hand', 0.07, (0, y, 0.52), 'Skin')
        a.location = (0, y, 0.92)
        arms.append((a, hand))
    # join limb pieces into their nodes so each limb animates as one
    def merge(base, extra):
        for mod in list(base.modifiers):
            bpy.context.view_layer.objects.active = base
            bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.ops.object.select_all(action='DESELECT')
        for e in extra:
            for mod in list(e.modifiers):
                bpy.context.view_layer.objects.active = e
                bpy.ops.object.modifier_apply(modifier=mod.name)
            e.select_set(True)
        base.select_set(True)
        bpy.context.view_layer.objects.active = base
        nm = base.name
        bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active
        o.name = nm
        return o
    legL = merge(legL, [p[0]])
    legR = merge(legR, [p[1]])
    head = merge(head, head_parts)
    armL = merge(arms[0][0], [arms[0][1]])
    armR = merge(arms[1][0], [arms[1][1]])
    torso = merge(torso, [apron] if apron else [])
    return group(name, [legL, legR, torso, head, armL, armR], join=False)


@asset
def chef():
    return person('chef', True)


@asset
def guest():
    return person('guest', False)


# ------------------------------------------------------------------ kitchen stations (1x1 m footprint, front = +X)

def counter_base(top='steel', body='cream', h=0.9):
    return [box('body', (0.96, 0.96, h - 0.06), (0, 0, (h - 0.06) / 2), body, 0.03),
            box('kick', (0.9, 0.9, 0.1), (0.02, 0, 0.05), 'woodDark', 0.01),
            box('top', (1.0, 1.0, 0.06), (0, 0, h - 0.03), top, 0.02)]


@asset
def counter():
    return group('counter', counter_base('woodLight', 'cream') + [box('drawer', (0.02, 0.7, 0.2), (0.49, 0, 0.62), 'woodLight', 0.01),
                                                                   box('knob', (0.04, 0.12, 0.03), (0.5, 0, 0.62), 'steelDark', 0.01)])


@asset
def board():
    parts = counter_base('woodLight', 'cream')
    parts += [box('board', (0.55, 0.7, 0.05), (0, 0, 0.925), 'woodLight', 0.02),
              box('knife', (0.04, 0.3, 0.01), (0.12, -0.15, 0.96), 'steel', 0.005),
              box('handle', (0.05, 0.1, 0.03), (0.12, 0.05, 0.965), 'black', 0.01)]
    return group('board', parts)


@asset
def fridge():
    parts = [box('body', (0.9, 0.95, 1.9), (0, 0, 0.95), 'white', 0.06),
             box('split', (0.02, 0.9, 0.02), (0.46, 0, 1.25), 'steelDark', 0.005),
             box('h1', (0.06, 0.05, 0.35), (0.48, -0.35, 1.55), 'steel', 0.02),
             box('h2', (0.06, 0.05, 0.45), (0.48, -0.35, 0.85), 'steel', 0.02),
             box('logo', (0.01, 0.3, 0.08), (0.455, 0.15, 1.7), 'teal', 0.005)]
    return group('fridge', parts)


@asset
def grill():
    parts = counter_base('steelDark', 'steel')
    parts += [box('plate', (0.85, 0.9, 0.04), (0, 0, 0.92), 'black', 0.01)]
    for i in range(6):
        parts.append(box(f'bar{i}', (0.8, 0.03, 0.02), (0, -0.37 + i * 0.148, 0.945), 'steelDark', 0.005))
    for i, y in enumerate((-0.25, 0, 0.25)):
        parts.append(cyl(f'knob{i}', 0.04, 0.04, (0.5, y, 0.55), 'red', 10, 0.01, rot=(0, math.pi / 2, 0)))
    return group('grill', parts)


@asset
def fryer():
    parts = counter_base('steel', 'steel')
    parts += [box('well', (0.7, 0.75, 0.04), (0, 0, 0.915), 'pot', 0.01),
              box('oil', (0.66, 0.7, 0.02), (0, 0, 0.93), mat('oil', (0.95, 0.75, 0.2), 0.1), 0.005),
              box('basketH', (0.05, 0.05, 0.3), (0.35, 0.15, 1.05), 'black', 0.01),
              box('panel', (0.02, 0.5, 0.18), (0.49, 0, 0.7), 'black', 0.01),
              box('led', (0.02, 0.08, 0.04), (0.5, 0.15, 0.72), mat('ledRed', (1, 0.2, 0.1), emit=3), 0.005)]
    return group('fryer', parts)


@asset
def stove():
    parts = counter_base('black', 'steel')
    for i, (x, y) in enumerate(((-0.22, -0.22), (-0.22, 0.22), (0.22, -0.22), (0.22, 0.22))):
        parts.append(cyl(f'burner{i}', 0.15, 0.02, (x, y, 0.91), 'steelDark', 16, 0.005))
    parts += [cyl('pot', 0.22, 0.3, (0, 0, 1.06), 'pot', 20, 0.02),
              cyl('water', 0.2, 0.01, (0, 0, 1.2), mat('water', PALETTE['water'], 0.1), 20, 0),
              box('potH1', (0.06, 0.14, 0.03), (0, 0.27, 1.17), 'black', 0.01),
              box('potH2', (0.06, 0.14, 0.03), (0, -0.27, 1.17), 'black', 0.01)]
    for i, y in enumerate((-0.3, -0.1, 0.1, 0.3)):
        parts.append(cyl(f'knob{i}', 0.035, 0.04, (0.5, y, 0.75), 'black', 10, 0.01, rot=(0, math.pi / 2, 0)))
    return group('stove', parts)


@asset
def oven():
    parts = [box('body', (0.96, 0.96, 1.3), (0, 0, 0.65), 'red', 0.06),
             box('door', (0.03, 0.75, 0.55), (0.49, 0, 0.6), 'black', 0.02),
             box('window', (0.01, 0.55, 0.3), (0.505, 0, 0.62), mat('ovenGlow', (1.0, 0.55, 0.15), emit=1.5), 0.005),
             box('handle', (0.06, 0.6, 0.04), (0.53, 0, 0.92), 'steel', 0.015),
             box('top', (1.0, 1.0, 0.06), (0, 0, 1.33), 'black', 0.02),
             cyl('flue', 0.12, 0.5, (-0.25, 0, 1.6), 'steelDark', 12, 0.01)]
    for i, y in enumerate((-0.3, 0.3)):
        parts.append(cyl(f'dial{i}', 0.05, 0.03, (0.5, y, 1.1), 'cream', 12, 0.01, rot=(0, math.pi / 2, 0)))
    return group('oven', parts)


@asset
def sink():
    parts = counter_base('steel', 'cream')
    parts += [box('basin', (0.6, 0.7, 0.04), (0, 0, 0.915), mat('basin', (0.55, 0.58, 0.62), 0.2, 0.5), 0.01),
              box('water', (0.56, 0.66, 0.01), (0, 0, 0.94), mat('water', PALETTE['water'], 0.1), 0.0),
              cyl('tapPole', 0.025, 0.35, (-0.38, 0, 1.08), 'steel', 10, 0.005),
              box('tapArm', (0.25, 0.04, 0.04), (-0.27, 0, 1.25), 'steel', 0.01),
              sphere('suds1', 0.07, (0.05, 0.1, 0.95), 'white'), sphere('suds2', 0.05, (-0.1, -0.12, 0.95), 'white'),
              sphere('suds3', 0.06, (0.12, -0.15, 0.95), 'white')]
    return group('sink', parts)


@asset
def dishwasher():
    parts = counter_base('steel', 'steel')
    parts += [box('door', (0.02, 0.85, 0.65), (0.49, 0, 0.45), 'steelDark', 0.01),
              box('handle', (0.05, 0.6, 0.04), (0.51, 0, 0.75), 'black', 0.01),
              box('led', (0.02, 0.1, 0.04), (0.5, -0.3, 0.83), mat('ledGreen', (0.2, 1, 0.4), emit=3), 0.005),
              box('hood', (0.8, 0.9, 0.5), (0, 0, 1.2), 'steel', 0.04)]
    return group('dishwasher', parts)


@asset
def plates():
    parts = counter_base('woodLight', 'cream')
    return group('plates', parts)


@asset
def trash():
    parts = [cyl('bin', 0.3, 0.75, (0, 0, 0.375), 'steelDark', 16, 0.02, r2=0.33),
             cyl('lid', 0.35, 0.05, (0, 0, 0.78), 'black', 16, 0.02),
             box('pedal', (0.15, 0.2, 0.03), (0.33, 0, 0.03), 'black', 0.01)]
    return group('trash', parts)


@asset
def soda():
    parts = counter_base('woodLight', 'cream')
    parts += [box('machine', (0.5, 0.8, 0.6), (-0.15, 0, 1.2), 'red', 0.05),
              box('panel', (0.02, 0.65, 0.25), (0.105, 0, 1.33), mat('sodaGlow', (1, 0.9, 0.6), emit=1.2), 0.01)]
    for i, y in enumerate((-0.25, 0, 0.25)):
        parts.append(cyl(f'nozzle{i}', 0.03, 0.08, (0.08, y, 1.0), 'black', 8, 0.005))
    return group('soda', parts)


@asset
def pass_counter():
    parts = counter_base('steel', 'red')
    parts += [box('lampBar', (0.12, 0.9, 0.06), (0, 0, 1.75), 'steelDark', 0.02),
              box('lampGlow', (0.1, 0.85, 0.02), (0, 0, 1.715), mat('heat', (1, 0.55, 0.2), emit=2.5), 0.0),
              box('postL', (0.05, 0.05, 0.85), (0, 0.45, 1.33), 'steelDark', 0.01),
              box('postR', (0.05, 0.05, 0.85), (0, -0.45, 1.33), 'steelDark', 0.01)]
    return group('pass_counter', parts)


@asset
def chopper():
    parts = counter_base('steel', 'teal')
    parts += [cyl('bowl', 0.22, 0.25, (0, 0, 1.03), mat('glass', PALETTE['glass'], 0.05), 16, 0.01),
              cyl('motor', 0.18, 0.2, (0, 0, 1.25), 'teal', 16, 0.02), box('btn', (0.03, 0.08, 0.05), (0.17, 0, 1.25), 'red', 0.01)]
    return group('chopper', parts)


@asset
def robot():
    parts = [cyl('base', 0.32, 0.25, (0, 0, 0.125), 'steelDark', 16, 0.02),
             cyl('body', 0.25, 0.6, (0, 0, 0.55), 'teal', 16, 0.03, r2=0.2),
             sphere('head', 0.2, (0, 0, 1.0), 'white', (1, 1, 0.85)),
             box('visor', (0.05, 0.28, 0.08), (0.17, 0, 1.0), mat('visor', (0.3, 0.9, 1.0), emit=2), 0.01),
             cyl('antenna', 0.015, 0.2, (0, 0, 1.25), 'steel', 6, 0.0), sphere('bulb', 0.04, (0, 0, 1.36), mat('ledRed', (1, 0.2, 0.1), emit=3))]
    return group('robot', parts)


# ------------------------------------------------------------------ dining room

@asset
def table2():
    parts = [box('top', (0.9, 0.9, 0.06), (0, 0, 0.75), 'wood', 0.02), cyl('leg', 0.06, 0.72, (0, 0, 0.36), 'black', 10, 0.01),
             cyl('foot', 0.3, 0.04, (0, 0, 0.02), 'black', 14, 0.01), box('cloth', (0.5, 0.5, 0.01), (0, 0, 0.785), 'red', 0.0)]
    return group('table2', parts)


@asset
def table4():
    parts = [box('top', (1.6, 0.95, 0.06), (0, 0, 0.75), 'wood', 0.02), box('cloth', (1.0, 0.45, 0.01), (0, 0, 0.785), 'red', 0.0)]
    for i, (x, y) in enumerate(((0.65, 0.35), (-0.65, 0.35), (0.65, -0.35), (-0.65, -0.35))):
        parts.append(box(f'leg{i}', (0.07, 0.07, 0.72), (x, y, 0.36), 'woodDark', 0.01))
    return group('table4', parts)


@asset
def chair():
    parts = [box('seat', (0.45, 0.45, 0.06), (0, 0, 0.46), 'red', 0.03), box('back', (0.06, 0.42, 0.45), (-0.2, 0, 0.72), 'woodDark', 0.02)]
    for i, (x, y) in enumerate(((0.18, 0.18), (-0.18, 0.18), (0.18, -0.18), (-0.18, -0.18))):
        parts.append(box(f'leg{i}', (0.05, 0.05, 0.44), (x, y, 0.22), 'woodDark', 0.01))
    return group('chair', parts)


@asset
def plant():
    parts = [cyl('pot', 0.22, 0.4, (0, 0, 0.2), 'orange', 14, 0.02, r2=0.26), cyl('dirt', 0.24, 0.02, (0, 0, 0.4), 'dirt', 14, 0)]
    for i in range(7):
        a = i * 2 * math.pi / 7
        parts.append(sphere(f'leaf{i}', 0.18, (0.12 * math.cos(a), 0.12 * math.sin(a), 0.62 + (i % 3) * 0.1), 'plant', (0.8, 0.8, 1.3)))
    parts.append(sphere('leafTop', 0.2, (0, 0, 0.9), 'greenDark', (1, 1, 1.2)))
    return group('plant', parts)


@asset
def host_stand():
    parts = [box('body', (0.5, 0.7, 1.05), (0, 0, 0.525), 'woodDark', 0.04), box('top', (0.6, 0.8, 0.05), (0.03, 0, 1.08), 'wood', 0.02),
             box('book', (0.3, 0.4, 0.03), (0.05, 0, 1.12), 'red', 0.01), box('bell', (0.08, 0.08, 0.06), (0.1, 0.25, 1.13), 'gold', 0.02)]
    return group('host_stand', parts)


@asset
def register():
    parts = counter_base('woodLight', 'woodDark')
    parts += [box('till', (0.45, 0.55, 0.25), (-0.05, 0, 1.03), 'steelDark', 0.04),
              box('screen', (0.03, 0.4, 0.2), (0.12, 0, 1.28), mat('screen', (0.4, 1.0, 0.6), emit=1.5), 0.01),
              box('drawer', (0.4, 0.5, 0.06), (0.05, 0, 0.93), 'gold', 0.01)]
    return group('register', parts)


@asset
def tablet():
    return group('tablet', [box('stand', (0.08, 0.08, 0.12), (0, 0, 0.06), 'black', 0.01),
                            box('screen', (0.02, 0.22, 0.16), (0.02, 0, 0.17), mat('screen', (0.4, 1.0, 0.6), emit=1.5), 0.01)])


@asset
def lamp():
    parts = [cyl('cord', 0.01, 1.2, (0, 0, 0.6), 'black', 6, 0), cyl('shade', 0.08, 0.22, (0, 0, -0.1), 'teal', 16, 0.01, r2=0.25),
             sphere('bulb', 0.07, (0, 0, -0.2), mat('bulb', (1, 0.85, 0.6), emit=4))]
    return group('lamp', parts)


@asset
def door():
    parts = [box('frame', (0.15, 1.3, 2.3), (0, 0, 1.15), 'woodDark', 0.03), box('panel', (0.1, 1.1, 2.15), (0.03, 0, 1.08), 'teal', 0.03),
             box('glass', (0.02, 0.7, 0.9), (0.085, 0, 1.45), mat('glass', PALETTE['glass'], 0.05), 0.01),
             box('handle', (0.06, 0.05, 0.3), (0.12, -0.4, 1.05), 'gold', 0.02)]
    return group('door', parts)


@asset
def window():
    parts = [box('frame', (0.15, 1.8, 1.3), (0, 0, 0), 'white', 0.03), box('glass', (0.05, 1.6, 1.1), (0, 0, 0), mat('glass', PALETTE['glass'], 0.05), 0.0),
             box('mullion', (0.08, 0.05, 1.1), (0, 0, 0), 'white', 0.01), box('awning', (0.5, 2.0, 0.08), (0.25, 0, 0.75), 'red', 0.03, rot=(0, 0.35, 0))]
    return group('window', parts)


@asset
def menu_board():
    parts = [box('board', (0.06, 1.6, 0.9), (0, 0, 0), 'black', 0.03), box('frame', (0.04, 1.7, 1.0), (-0.02, 0, 0), 'woodDark', 0.03)]
    for i in range(5):
        parts.append(box(f'line{i}', (0.01, 0.9 - (i % 2) * 0.3, 0.05), (0.035, -0.15, 0.3 - i * 0.15), 'cream', 0.0))
        parts.append(box(f'price{i}', (0.01, 0.2, 0.05), (0.035, 0.6, 0.3 - i * 0.15), 'yellow', 0.0))
    return group('menu_board', parts)


@asset
def shelf():
    parts = [box('board', (0.3, 1.6, 0.05), (0, 0, 0), 'woodLight', 0.01)]
    cols = ['red', 'yellow', 'teal', 'green', 'orange']
    for i in range(5):
        parts.append(cyl(f'jar{i}', 0.07, 0.2 + (i % 2) * 0.06, (0, -0.6 + i * 0.3, 0.13 + (i % 2) * 0.03), cols[i], 10, 0.01))
    return group('shelf', parts)


# ------------------------------------------------------------------ food & tableware (centred at the base)

@asset
def plate():
    return group('plate', [cyl('plate', 0.2, 0.03, (0, 0, 0.015), 'white', 24, 0.01, r2=0.23)])


@asset
def plate_dirty():
    return group('plate_dirty', [cyl('plate', 0.2, 0.03, (0, 0, 0.015), 'white', 24, 0.01, r2=0.23),
                                 sphere('smear', 0.08, (0.05, 0.04, 0.03), 'sauce', (1.3, 0.8, 0.15)),
                                 sphere('crumb', 0.03, (-0.08, -0.06, 0.035), 'bunTop', (1, 1, 0.5))])


def food(name, parts):
    ASSETS[name] = lambda: group(name, parts())


food('bun', lambda: [sphere('top', 0.13, (0, 0, 0.06), 'bunTop', (1, 1, 0.55)), cyl('bottom', 0.13, 0.05, (0, 0, 0.025), 'bun', 16, 0.015)])
food('bun_top', lambda: [sphere('top', 0.13, (0, 0, 0.0), 'bunTop', (1, 1, 0.55))])
food('bun_bottom', lambda: [cyl('bottom', 0.13, 0.05, (0, 0, 0.025), 'bun', 16, 0.015)])
food('patty_raw', lambda: [cyl('p', 0.12, 0.04, (0, 0, 0.02), 'meatRaw', 14, 0.012)])
food('patty_cooked', lambda: [cyl('p', 0.12, 0.045, (0, 0, 0.022), 'meatCooked', 14, 0.012)])
food('patty_burnt', lambda: [cyl('p', 0.11, 0.04, (0, 0, 0.02), 'burnt', 10, 0.012)])
food('lettuce', lambda: [sphere('l', 0.12, (0, 0, 0.1), 'green', (1, 1, 0.85)), sphere('l2', 0.08, (0.04, 0.03, 0.16), 'greenDark', (1, 1, 0.8))])
food('lettuce_chopped', lambda: [cyl('l', 0.13, 0.02, (0, 0, 0.01), 'green', 9, 0.0)])
food('tomato', lambda: [sphere('t', 0.09, (0, 0, 0.085), 'tomato', (1, 1, 0.9)), cyl('stem', 0.02, 0.03, (0, 0, 0.17), 'greenDark', 6, 0)])
food('tomato_chopped', lambda: [cyl('t1', 0.07, 0.02, (0.04, 0.02, 0.01), 'tomato', 12, 0.0), cyl('t2', 0.07, 0.02, (-0.04, -0.03, 0.02), 'tomato', 12, 0.0)])
food('cheese', lambda: [box('c', (0.2, 0.2, 0.02), (0, 0, 0.01), 'cheese', 0.004)])
food('potato', lambda: [sphere('p', 0.09, (0, 0, 0.07), 'potato', (1.25, 0.9, 0.8))])
food('fries_raw', lambda: [box(f'f{i}', (0.03, 0.03, 0.16), (0.04 * (i % 3) - 0.04, 0.04 * (i // 3) - 0.02, 0.08), 'potato', 0.005) for i in range(6)])
food('fries', lambda: [cyl('cup', 0.08, 0.13, (0, 0, 0.065), 'red', 12, 0.01, r2=0.1)] +
     [box(f'f{i}', (0.025, 0.025, 0.14), (0.035 * (i % 3) - 0.035, 0.035 * (i // 3) - 0.02, 0.16), 'fries', 0.004) for i in range(6)])
food('pasta_raw', lambda: [box(f's{i}', (0.012, 0.25, 0.012), (0, 0.0, 0.01 + i * 0.013), 'pasta', 0.0) for i in range(5)])
food('pasta_cooked', lambda: [sphere('n', 0.13, (0, 0, 0.04), 'pasta', (1, 1, 0.4)), sphere('n2', 0.08, (0.03, 0.02, 0.08), 'pasta', (1, 1, 0.5))])
food('fish_raw', lambda: [sphere('body', 0.1, (0, 0, 0.05), 'fishRaw', (1.8, 0.7, 0.5)), box('tail', (0.08, 0.12, 0.02), (-0.2, 0, 0.05), 'fishRaw', 0.01)])
food('fish_fried', lambda: [sphere('body', 0.1, (0, 0, 0.05), 'fishFried', (1.8, 0.75, 0.55))])
food('steak_raw', lambda: [cyl('s', 0.13, 0.05, (0, 0, 0.025), 'meatRaw', 9, 0.015, r2=0.12)])
food('steak_cooked', lambda: [cyl('s', 0.13, 0.05, (0, 0, 0.025), 'meatCooked', 9, 0.015, r2=0.12),
                              box('grill1', (0.2, 0.015, 0.01), (0, 0.03, 0.052), 'burnt', 0), box('grill2', (0.2, 0.015, 0.01), (0, -0.04, 0.052), 'burnt', 0)])
food('dough', lambda: [cyl('d', 0.17, 0.03, (0, 0, 0.015), 'dough', 18, 0.012)])
food('pizza', lambda: [cyl('crust', 0.19, 0.035, (0, 0, 0.017), 'pizzaBaked', 20, 0.015), cyl('sauce', 0.16, 0.01, (0, 0, 0.037), 'sauce', 20, 0),
                       cyl('cheese', 0.15, 0.008, (0, 0, 0.043), 'cheese', 16, 0)] +
     [cyl(f'pep{i}', 0.025, 0.008, (0.08 * math.cos(i * 1.26), 0.08 * math.sin(i * 1.26), 0.05), 'tomato', 8, 0) for i in range(5)])
food('soup', lambda: [cyl('bowl', 0.1, 0.09, (0, 0, 0.045), 'white', 16, 0.01, r2=0.14), cyl('soup', 0.13, 0.01, (0, 0, 0.085), 'soup', 16, 0)])
food('drink', lambda: [cyl('cup', 0.05, 0.16, (0, 0, 0.08), 'white', 12, 0.01, r2=0.06), cyl('soda', 0.055, 0.01, (0, 0, 0.16), 'soda', 12, 0),
                       cyl('straw', 0.008, 0.12, (0.02, 0, 0.2), 'red', 6, 0)])
food('cash', lambda: [box('bill', (0.16, 0.08, 0.01), (0, 0, 0.005), mat('bill', (0.45, 0.75, 0.4)), 0.002),
                      cyl('coin1', 0.025, 0.01, (0.06, 0.07, 0.005), 'gold', 10, 0), cyl('coin2', 0.025, 0.01, (0.03, 0.08, 0.015), 'gold', 10, 0)])
food('fire', lambda: [sphere('f1', 0.12, (0, 0, 0.12), mat('flame', PALETTE['fire'], emit=4), (1, 1, 1.6)),
                      sphere('f2', 0.08, (0.05, 0.03, 0.2), mat('flameY', (1, 0.85, 0.2), emit=4), (1, 1, 1.5))])


def build(names=None):
    done = []
    for name, fn in ASSETS.items():
        if names and name not in names:
            continue
        objs = fn()
        export(name, objs)
        done.append(name)
    return done


RESULT = build()
print('exported', len(RESULT), RESULT)
