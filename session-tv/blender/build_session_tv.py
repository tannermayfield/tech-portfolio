"""Build the SessionTV cabinet in Blender and render the layers the website uses.

Run inside Blender (Scripting tab, or via MCP):

    exec(open(r"<repo>/session-tv/blender/build_session_tv.py").read())
    build()            # (re)creates the "SessionTV" scene, leaves other scenes alone
    render_all(OUT)    # writes cabinet / glass / knob / button images

Coordinate contract with the site
---------------------------------
On desktop the TV is laid out at a fixed 1280 x 628 CSS px (local.css, `.room`) and
scaled with `zoom`, so every position below is a layout pixel measured from `.room`
in the browser. 1 layout px == 1 mm in Blender:

    world X = (px - 640) / 1000        world Z = (314 - py) / 1000

The TV faces -Y. Orthographic cameras frame exact CSS boxes, so the renders drop
straight onto the DOM boxes with `background-size: 100% 100%`.
"""
import bpy, bmesh, math, os
from mathutils import Vector

SCENE = "SessionTV"
COL = "SessionTV"

# ---- layout boxes (px, measured from .room at zoom 1) -------------------------
CAB = (6, 6, 1274, 622); CAB_R = 46.08                      # .tv-body
FACE = (43.12, 43.12, 1236.88, 584.89); FACE_R = 28.16      # .tv-bezel + .tv-panel
DIV_X = 1099.25                                             # bezel | panel seam
CRT = (68.71, 68.71, 1073.66, 559.29)                       # .crt (radius 7% / 10%)
CRT_RX, CRT_RY = 0.07 * (CRT[2] - CRT[0]), 0.10 * (CRT[3] - CRT[1])
TIMER = (1111.09, 59.39, 1225.05, 108.95); TIMER_R = 10     # #tv-timer
SPEAKER = (1111.09, 280.23, 1225.05, 494.16); SPEAKER_R = 9  # .speaker
SONG = (1111.09, 505.99, 1225.05, 571.57); SONG_R = 5       # #song-note
KNOB_C = (1168.06, 181.46); KNOB_R = 62.16 / 2              # #knob-main (measure at rotate(0deg)!)
BTN_CS = [(1139.57, 241.39), (1196.55, 241.39)]; BTN_R = 23.68 / 2  # .rbtn i

# depth (metres, -Y is toward the viewer)
Y_CAB = -0.034      # cabinet front
Y_FACE = -0.022     # cream face plate front
Y_GASKET = -0.026   # tube surround front


def W(px, py):
    return Vector(((px - 640) / 1000.0, 0.0, (314 - py) / 1000.0))


def grow(box, d):
    return (box[0] - d, box[1] - d, box[2] + d, box[3] + d)


# ---- outlines ----------------------------------------------------------------
def rrect(box, rx, ry=None, seg=16):
    """CSS-style rounded rectangle (elliptical corners) as px points, clockwise on screen."""
    ry = rx if ry is None else ry
    x0, y0, x1, y1 = box
    rx = min(rx, (x1 - x0) / 2); ry = min(ry, (y1 - y0) / 2)
    corners = [((x1 - rx, y0 + ry), -90), ((x1 - rx, y1 - ry), 0),
               ((x0 + rx, y1 - ry), 90), ((x0 + rx, y0 + ry), 180)]
    pts = []
    for (cx, cy), a0 in corners:
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            pts.append((cx + rx * math.cos(a), cy + ry * math.sin(a)))
    return pts


def circle(c, r, seg=64):
    return [(c[0] + r * math.cos(2 * math.pi * i / seg), c[1] + r * math.sin(2 * math.pi * i / seg)) for i in range(seg)]


# ---- scene plumbing ----------------------------------------------------------
def scene():
    return bpy.data.scenes[SCENE]


def link(obj):
    scene().collection.children[0].objects.link(obj)
    return obj


def prism(name, pts, y_front, depth, mat=None):
    """Extrude a px outline from y_front backwards (+Y) by depth."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    front = [bm.verts.new(W(*p) + Vector((0, y_front, 0))) for p in pts]
    back = [bm.verts.new(W(*p) + Vector((0, y_front + depth, 0))) for p in pts]
    n = len(pts)
    # fan caps from a centre vertex: exact booleans misbehave on 60+ vertex n-gons
    cx = sum(p[0] for p in pts) / n; cy = sum(p[1] for p in pts) / n
    fc = bm.verts.new(W(cx, cy) + Vector((0, y_front, 0)))
    bc = bm.verts.new(W(cx, cy) + Vector((0, y_front + depth, 0)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((fc, front[i], front[j]))
        bm.faces.new((bc, back[j], back[i]))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front[j], front[i], back[i], back[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    ob = link(bpy.data.objects.new(name, me))
    if mat:
        ob.data.materials.append(mat)
    return ob


def bevel(ob, width, seg=4, angle=35, harden=True):
    m = ob.modifiers.new("Bevel", 'BEVEL')
    m.width = width; m.segments = seg; m.limit_method = 'ANGLE'
    m.angle_limit = math.radians(angle); m.harden_normals = harden
    m.miter_outer = 'MITER_ARC'
    return m


def cut(ob, cutter):
    m = ob.modifiers.new("Cut " + cutter.name, 'BOOLEAN')
    m.operation = 'DIFFERENCE'; m.object = cutter; m.solver = 'EXACT'
    cutter.hide_render = True; cutter.hide_viewport = True
    cutter.display_type = 'WIRE'
    return m


def smooth(ob):
    for p in ob.data.polygons:
        p.use_smooth = True
    m = ob.modifiers.new("WeightedNormal", 'WEIGHTED_NORMAL')
    m.keep_sharp = True


# ---- materials ---------------------------------------------------------------
def hexc(h, a=1.0):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return (*lin, a)


def new_mat(name):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial'); out.location = (600, 0)
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled'); bsdf.location = (300, 0)
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    return m, nt, bsdf


def ramp(nt, stops, loc=(0, 0)):
    r = nt.nodes.new('ShaderNodeValToRGB'); r.location = loc
    el = r.color_ramp.elements
    while len(el) > 1:
        el.remove(el[-1])
    el[0].position, el[0].color = stops[0][0], hexc(stops[0][1])
    for pos, col in stops[1:]:
        e = el.new(pos); e.color = hexc(col)
    return r


def mat_walnut():
    m, nt, b = new_mat("STV_Walnut")
    tc = nt.nodes.new('ShaderNodeTexCoord'); tc.location = (-1200, 0)
    mp = nt.nodes.new('ShaderNodeMapping'); mp.location = (-1000, 0)
    mp.inputs['Scale'].default_value = (0.6, 1.0, 9.0)       # long horizontal grain
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    wave = nt.nodes.new('ShaderNodeTexWave'); wave.location = (-760, 120)
    wave.wave_type = 'BANDS'; wave.bands_direction = 'Z'
    wave.inputs['Scale'].default_value = 1.4
    wave.inputs['Distortion'].default_value = 11.0
    wave.inputs['Detail'].default_value = 4.0
    wave.inputs['Detail Scale'].default_value = 1.4
    nt.links.new(mp.outputs[0], wave.inputs['Vector'])
    noise = nt.nodes.new('ShaderNodeTexNoise'); noise.location = (-760, -200)
    noise.inputs['Scale'].default_value = 60.0
    noise.inputs['Detail'].default_value = 8.0
    nt.links.new(mp.outputs[0], noise.inputs['Vector'])
    mix = nt.nodes.new('ShaderNodeMath'); mix.operation = 'MULTIPLY_ADD'; mix.location = (-520, 0)
    nt.links.new(wave.outputs['Fac'], mix.inputs[0]); mix.inputs[1].default_value = 0.75
    nt.links.new(noise.outputs['Fac'], mix.inputs[2])
    r = ramp(nt, [(0.1, '#3f2517'), (0.4, '#5c3520'), (0.7, '#74452a'), (1.0, '#8a5634')], (-300, 120))
    nt.links.new(mix.outputs[0], r.inputs[0])
    nt.links.new(r.outputs[0], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.42
    b.inputs['Coat Weight'].default_value = 0.35
    b.inputs['Coat Roughness'].default_value = 0.22
    bump = nt.nodes.new('ShaderNodeBump'); bump.location = (0, -260)
    bump.inputs['Strength'].default_value = 0.12; bump.inputs['Distance'].default_value = 0.0004
    nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs[0], b.inputs['Normal'])
    return m


def mat_cream():
    m, nt, b = new_mat("STV_Cream")
    tc = nt.nodes.new('ShaderNodeTexCoord'); tc.location = (-900, 0)
    grad = nt.nodes.new('ShaderNodeSeparateXYZ'); grad.location = (-700, 120)
    nt.links.new(tc.outputs['Object'], grad.inputs[0])
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.location = (-500, 120)
    mr.inputs['From Min'].default_value = -0.6; mr.inputs['From Max'].default_value = 0.6
    nt.links.new(grad.outputs['X'], mr.inputs['Value'])
    r = ramp(nt, [(0.0, '#e6dfcb'), (1.0, '#c9c0a8')], (-300, 120))
    nt.links.new(mr.outputs[0], r.inputs[0])
    nt.links.new(r.outputs[0], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.48
    b.inputs['Coat Weight'].default_value = 0.12
    # fine horizontal brushed texture
    mp = nt.nodes.new('ShaderNodeMapping'); mp.location = (-700, -200)
    mp.inputs['Scale'].default_value = (1.0, 1.0, 120.0)
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.location = (-500, -200)
    nz.inputs['Scale'].default_value = 40.0; nz.inputs['Detail'].default_value = 6.0
    nt.links.new(mp.outputs[0], nz.inputs['Vector'])
    bump = nt.nodes.new('ShaderNodeBump'); bump.location = (0, -200)
    bump.inputs['Strength'].default_value = 0.05; bump.inputs['Distance'].default_value = 0.0002
    nt.links.new(nz.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs[0], b.inputs['Normal'])
    return m


def mat_plain(name, col, rough, metal=0.0, coat=0.0):
    m, nt, b = new_mat(name)
    b.inputs['Base Color'].default_value = hexc(col)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat
    return m


def mat_cloth():
    m, nt, b = new_mat("STV_GrilleCloth")
    tc = nt.nodes.new('ShaderNodeTexCoord'); tc.location = (-1000, 0)
    sep = nt.nodes.new('ShaderNodeSeparateXYZ'); sep.location = (-800, 0)
    nt.links.new(tc.outputs['Object'], sep.inputs[0])
    waves = []
    for i, axis in enumerate(('X', 'Z')):
        mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.location = (-600, 150 - 300 * i)
        mul.inputs[1].default_value = math.pi * 2 / 0.0030      # ~3 mm thread pitch
        nt.links.new(sep.outputs[axis], mul.inputs[0])
        sn = nt.nodes.new('ShaderNodeMath'); sn.operation = 'SINE'; sn.location = (-420, 150 - 300 * i)
        nt.links.new(mul.outputs[0], sn.inputs[0])
        waves.append(sn)
    weave = nt.nodes.new('ShaderNodeMath'); weave.operation = 'MULTIPLY'; weave.location = (-240, 0)
    nt.links.new(waves[0].outputs[0], weave.inputs[0]); nt.links.new(waves[1].outputs[0], weave.inputs[1])
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.location = (-420, -350)
    nz.inputs['Scale'].default_value = 90.0
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    add = nt.nodes.new('ShaderNodeMath'); add.operation = 'MULTIPLY_ADD'; add.location = (-80, 0)
    nt.links.new(weave.outputs[0], add.inputs[0]); add.inputs[1].default_value = 0.9
    nt.links.new(nz.outputs['Fac'], add.inputs[2])
    r = ramp(nt, [(0.05, '#25261d'), (0.45, '#4d4a38'), (0.85, '#8a7c5e')], (80, 120))
    nt.links.new(add.outputs[0], r.inputs[0])
    nt.links.new(r.outputs[0], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.9
    b.inputs['Sheen Weight'].default_value = 0.4
    bump = nt.nodes.new('ShaderNodeBump'); bump.location = (80, -200)
    bump.inputs['Strength'].default_value = 0.6; bump.inputs['Distance'].default_value = 0.0006
    nt.links.new(add.outputs[0], bump.inputs['Height'])
    nt.links.new(bump.outputs[0], b.inputs['Normal'])
    return m


def mat_glass():
    """Dark CRT faceplate glass: black base, so only reflections remain."""
    m, nt, b = new_mat("STV_TubeGlass")
    b.inputs['Base Color'].default_value = (0, 0, 0, 1)
    b.inputs['Roughness'].default_value = 0.06
    b.inputs['IOR'].default_value = 1.52
    b.inputs['Specular IOR Level'].default_value = 0.5
    # Fake a deeply curved tube face in the normals only. An ortho camera sends parallel
    # rays, so the real (shallow) bulge would reflect nothing but what is straight behind
    # the viewer; tilting the normal by distance from the centre spreads the reflection
    # across the face the way a real CRT does, without moving the silhouette.
    geo = nt.nodes.new('ShaderNodeNewGeometry'); geo.location = (-800, -200)
    sub = nt.nodes.new('ShaderNodeVectorMath'); sub.operation = 'SUBTRACT'; sub.location = (-600, -200)
    cc = W((CRT[0] + CRT[2]) / 2, (CRT[1] + CRT[3]) / 2)
    sub.inputs[1].default_value = (cc.x, 0.0, cc.z)
    nt.links.new(geo.outputs['Position'], sub.inputs[0])
    mul = nt.nodes.new('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY'; mul.location = (-420, -200)
    mul.inputs[1].default_value = (0.8, 0.0, 1.3)
    nt.links.new(sub.outputs[0], mul.inputs[0])
    add = nt.nodes.new('ShaderNodeVectorMath'); add.operation = 'ADD'; add.location = (-240, -200)
    add.inputs[1].default_value = (0.0, -1.0, 0.0)
    nt.links.new(mul.outputs[0], add.inputs[0])
    nrm = nt.nodes.new('ShaderNodeVectorMath'); nrm.operation = 'NORMALIZE'; nrm.location = (-60, -200)
    nt.links.new(add.outputs[0], nrm.inputs[0])
    nt.links.new(nrm.outputs[0], b.inputs['Normal'])
    return m


# ---- parts -------------------------------------------------------------------
def knurl_ring(name, c, r_out, r_in, y_front, depth, n, mat):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    pts = []
    for i in range(n * 2):
        a = 2 * math.pi * i / (n * 2)
        r = r_out if i % 2 == 0 else r_in
        pts.append((c[0] + r * math.cos(a), c[1] + r * math.sin(a)))
    front = [bm.verts.new(W(*p) + Vector((0, y_front, 0))) for p in pts]
    back = [bm.verts.new(W(*p) + Vector((0, y_front + depth, 0))) for p in pts]
    fc = bm.verts.new(W(*c) + Vector((0, y_front, 0)))
    bc = bm.verts.new(W(*c) + Vector((0, y_front + depth, 0)))
    for i in range(len(pts)):
        j = (i + 1) % len(pts)
        bm.faces.new((fc, front[i], front[j])); bm.faces.new((bc, back[j], back[i]))
    for i in range(len(pts)):
        j = (i + 1) % len(pts)
        bm.faces.new((front[j], front[i], back[i], back[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    ob = link(bpy.data.objects.new(name, me))
    ob.data.materials.append(mat)
    return ob


def dome(name, c, r, y_base, height, mat, seg=48):
    """A shallow spherical cap facing -Y."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=24, radius=1.0)
    ob = bpy.context.active_object
    for col in ob.users_collection:
        col.objects.unlink(ob)
    link(ob)
    ob.name = name
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.y > -0.0], context='VERTS')
    bm.to_mesh(ob.data); bm.free()
    ob.scale = (r / 1000, height, r / 1000)
    ob.location = W(*c) + Vector((0, y_base, 0))
    ob.rotation_euler = (0, 0, 0)
    ob.data.materials.append(mat)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def build():
    # fresh scene, other scenes untouched
    if SCENE in bpy.data.scenes:
        old = bpy.data.scenes[SCENE]
        for ob in list(old.collection.all_objects):
            bpy.data.objects.remove(ob, do_unlink=True)
        bpy.data.scenes.remove(old)
    for c in [c for c in bpy.data.collections if c.name.startswith(COL) and not c.users]:
        bpy.data.collections.remove(c)
    for me in [m for m in bpy.data.meshes if not m.users]:
        bpy.data.meshes.remove(me)
    sc = bpy.data.scenes.new(SCENE)
    bpy.context.window.scene = sc
    col = bpy.data.collections.new(COL)
    sc.collection.children.link(col)
    sc.unit_settings.system = 'METRIC'

    walnut, cream = mat_walnut(), mat_cream()
    rubber = mat_plain("STV_Gasket", '#1a1c1a', 0.55)
    gasket_step = mat_plain("STV_GasketStep", '#3e403d', 0.5)
    lip = mat_plain("STV_GasketLip", '#a3a397', 0.35, coat=0.3)
    brass = mat_plain("STV_Brass", '#b9a273', 0.28, metal=1.0)
    bakelite = mat_plain("STV_Bakelite", '#3a2c22', 0.32, coat=0.6)
    pointer = mat_plain("STV_PointerInlay", '#ece1c6', 0.4)
    black = mat_plain("STV_BlackGlass", '#050705', 0.15)
    cloth, glass = mat_cloth(), mat_glass()
    seam = mat_plain("STV_Seam", '#2d2017', 0.6)

    # cabinet: rounded walnut box with a pocket for the face plate
    cab = prism("Cabinet", rrect(CAB, CAB_R), Y_CAB, 0.42, walnut)
    pocket = prism("cut_FacePocket", rrect(grow(FACE, 2.0), FACE_R + 2), Y_CAB - 0.01, 0.064)  # deep cavity, floor at +0.020
    bevel(cab, 0.016, seg=6)
    cut(cab, pocket)
    bevel(cab, 0.0025, seg=3, angle=50)
    smooth(cab)
    # tapered back bell, like a real tube set
    back = prism("CabinetBack", rrect((150, 70, 1130, 560), 60), 0.38, 0.22, walnut)
    bevel(back, 0.03, seg=6)
    smooth(back)

    # dark seam visible in the 2px gap around the face plate
    prism("PocketFloor", rrect(grow(FACE, 2.0), FACE_R + 2), 0.012, 0.004, seam)

    # cream face plate (bezel + control panel) with openings
    face = prism("FacePlate", rrect(FACE, FACE_R), Y_FACE, 0.010, cream)
    cutters = [
        prism("cut_Tube", rrect(grow(CRT, 12), CRT_RX + 12, CRT_RY + 12), Y_FACE - 0.01, 0.03),
        prism("cut_Timer", rrect(grow(TIMER, 3), TIMER_R + 3), Y_FACE - 0.01, 0.03),
        prism("cut_Speaker", rrect(SPEAKER, SPEAKER_R), Y_FACE - 0.01, 0.03),
        prism("cut_Song", rrect(grow(SONG, 2), SONG_R + 2), Y_FACE - 0.01, 0.0115),
        prism("cut_KnobWell", circle(KNOB_C, KNOB_R + 5), Y_FACE - 0.01, 0.0118),
        prism("cut_Seam", rrect((DIV_X - 0.8, FACE[1] - 2, DIV_X + 0.8, FACE[3] + 2), 0), Y_FACE - 0.01, 0.0109),
    ]
    for c in cutters:
        cut(face, c)
    bevel(face, 0.0018, seg=3, angle=40)
    smooth(face)

    # tube surround: dark rounded gasket, a grey inner step, a pale outer lip
    g = prism("TubeGasket", rrect(grow(CRT, 11), CRT_RX + 11, CRT_RY + 11), Y_GASKET, 0.03, rubber)
    cut(g, prism("cut_GasketHole", rrect(grow(CRT, 3.5), CRT_RX + 3.5, CRT_RY + 3.5), Y_GASKET - 0.01, 0.06))
    bevel(g, 0.0045, seg=6, angle=30)
    smooth(g)
    st = prism("TubeGasketStep", rrect(grow(CRT, 4), CRT_RX + 4, CRT_RY + 4), -0.020, 0.02, gasket_step)
    cut(st, prism("cut_StepHole", rrect(CRT, CRT_RX, CRT_RY), -0.03, 0.06))
    bevel(st, 0.0012, seg=3)
    smooth(st)
    lp = prism("TubeLip", rrect(grow(CRT, 12.5), CRT_RX + 12.5, CRT_RY + 12.5), Y_FACE - 0.0015, 0.012, lip)
    cut(lp, prism("cut_LipHole", rrect(grow(CRT, 10.5), CRT_RX + 10.5, CRT_RY + 10.5), Y_FACE - 0.01, 0.04))
    bevel(lp, 0.0009, seg=3)
    smooth(lp)

    # curved CRT faceplate glass behind the gasket
    x0, y0, x1, y1 = grow(CRT, 8)
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=96, y_subdivisions=48, size=1.0)
    gl = bpy.context.active_object
    for c in gl.users_collection:
        c.objects.unlink(gl)
    link(gl)
    gl.name = "TubeGlass"
    gl.rotation_euler = (math.pi / 2, 0, 0)
    gl.scale = ((x1 - x0) / 1000, (y1 - y0) / 1000, 1)
    gl.location = W((x0 + x1) / 2, (y0 + y1) / 2) + Vector((0, -0.010, 0))
    for v in gl.data.vertices:
        u, w = v.co.x * 2, v.co.y * 2           # -1..1
        v.co.z = 0.012 * (1 - 0.55 * u * u - 0.45 * w * w)  # local +Z -> world -Y: bulges toward the viewer
    gl.data.materials.append(glass)
    for p in gl.data.polygons:
        p.use_smooth = True
    prism("TubeBack", rrect(grow(CRT, 14), 80), 0.0, 0.01, black)

    # timer window: brass bezel, black glass behind (digits stay HTML)
    tb = prism("TimerBezel", rrect(grow(TIMER, 3.2), TIMER_R + 3.2), Y_FACE - 0.0012, 0.012, brass)
    cut(tb, prism("cut_TimerBezelHole", rrect(grow(TIMER, 0.6), TIMER_R + 0.6), Y_FACE - 0.01, 0.04))
    bevel(tb, 0.0009, seg=3)
    smooth(tb)
    prism("TimerGlass", rrect(grow(TIMER, 2), TIMER_R + 2), -0.016, 0.004, black)

    # speaker: woven grille cloth recessed behind the opening, with a brass trim
    sp = prism("SpeakerCloth", rrect(grow(SPEAKER, 3), SPEAKER_R + 3), -0.0145, 0.003, cloth)
    st2 = prism("SpeakerTrim", rrect(grow(SPEAKER, 1.6), SPEAKER_R + 1.6), Y_FACE - 0.0008, 0.012, brass)
    cut(st2, prism("cut_SpeakerTrimHole", rrect(grow(SPEAKER, -0.6), SPEAKER_R - 0.6), Y_FACE - 0.01, 0.04))
    bevel(st2, 0.0007, seg=2)
    smooth(st2)

    # song-note seat (the brass card itself stays HTML)
    prism("SongSeat", rrect(grow(SONG, 2), SONG_R + 2), -0.0125, 0.004, seam)

    # main knob well + knob (knob renders as its own sprite so CSS can rotate it)
    prism("KnobWellFloor", circle(KNOB_C, KNOB_R + 5), -0.0115, 0.004, seam)
    ring = prism("KnobCollar", circle(KNOB_C, KNOB_R + 4.2, 96), -0.0226, 0.004, brass)
    cut(ring, prism("cut_KnobCollarHole", circle(KNOB_C, KNOB_R - 2, 96), -0.03, 0.06))
    bevel(ring, 0.0008, seg=2)
    smooth(ring)
    knob_parts = []
    sk = knurl_ring("Knob_Skirt", KNOB_C, KNOB_R, KNOB_R - 1.2, -0.034, 0.024, 48, bakelite)
    bevel(sk, 0.0012, seg=2, angle=60)
    smooth(sk)
    knob_parts.append(sk)
    cap = dome("Knob_Cap", KNOB_C, KNOB_R * 0.68, -0.034, 0.008, bakelite)
    knob_parts.append(cap)
    face_ring = prism("Knob_Face", circle(KNOB_C, KNOB_R - 1.2, 96), -0.0345, 0.002, bakelite)
    cut(face_ring, prism("cut_KnobFaceHole", circle(KNOB_C, KNOB_R * 0.66, 96), -0.05, 0.06))
    bevel(face_ring, 0.0009, seg=3); smooth(face_ring)
    knob_parts.append(face_ring)
    pw = 0.06 * KNOB_R      # matches the old CSS pointer: 7%..41% down the face, 5px wide
    ptr = prism("Knob_Pointer", rrect((KNOB_C[0] - pw, KNOB_C[1] - 0.86 * KNOB_R, KNOB_C[0] + pw, KNOB_C[1] - 0.18 * KNOB_R), pw * 0.95, seg=6),
                -0.0435, 0.010, pointer)
    bevel(ptr, 0.0007, seg=2); smooth(ptr)
    knob_parts.append(ptr)

    # menu / settings buttons + brass collars
    for i, c in enumerate(BTN_CS):
        prism(f"ButtonWell_{i}", circle(c, BTN_R + 4), -0.0115, 0.004, seam)
        col_ = prism(f"ButtonCollar_{i}", circle(c, BTN_R + 3.4, 64), -0.0226, 0.004, brass)
        cut(col_, prism(f"cut_ButtonCollarHole_{i}", circle(c, BTN_R + 1.2, 64), -0.03, 0.06))
        bevel(col_, 0.0007, seg=2); smooth(col_)
        stem = prism(f"Button_{i}_Body", circle(c, BTN_R, 64), -0.024, 0.014, bakelite)
        bevel(stem, 0.0016, seg=3); smooth(stem)
        dome(f"Button_{i}_Cap", c, BTN_R - 1.4, -0.024, 0.003, bakelite)

    setup_world_lights_camera()
    print("built", len(col.objects), "objects")


def setup_world_lights_camera():
    sc = scene()
    world = bpy.data.worlds.get("STV_World") or bpy.data.worlds.new("STV_World")
    world.use_nodes = True
    nt = world.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    r = ramp(nt, [(0.0, '#1b1714'), (0.5, '#4a4540'), (0.62, '#b7aea0'), (1.0, '#e6e0d6')])
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = -1; mr.inputs['From Max'].default_value = 1
    nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
    nt.links.new(mr.outputs[0], r.inputs[0])
    nt.links.new(r.outputs[0], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.3
    nt.links.new(bg.outputs[0], out.inputs[0])
    sc.world = world

    def area(name, loc, size, energy, color='#fff4e4', size_y=None):
        ld = bpy.data.lights.new(name, 'AREA')
        ld.energy = energy; ld.color = hexc(color)[:3]
        if size_y:
            ld.shape = 'RECTANGLE'; ld.size = size; ld.size_y = size_y
        else:
            ld.size = size
        ob = link(bpy.data.objects.new(name, ld))
        ob.location = loc
        d = Vector((0, 0, 0)) - Vector(loc)
        ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        return ob

    area("Key", (-1.3, -1.9, 1.35), 1.6, 85)
    area("Fill", (1.6, -2.1, 0.2), 2.0, 24, '#e8eeff')
    area("Top", (0.0, -0.9, 1.6), 2.6, 26, '#fff0dc', size_y=0.4)
    # a soft window that the screen glass reflects (camera never sees it)
    win = area("GlassWindow", (-0.55, -1.6, 0.35), 0.9, 60, '#ffffff', size_y=0.6)
    win.data.shape = 'RECTANGLE'

    cam_d = bpy.data.cameras.new("STV_Cam")
    cam_d.type = 'ORTHO'
    cam = link(bpy.data.objects.new("STV_Cam", cam_d))
    cam.rotation_euler = (math.pi / 2, 0, 0)
    cam_d.clip_start = 0.1; cam_d.clip_end = 10
    sc.camera = cam
    frame_box(CAB)

    try:
        sc.render.engine = 'CYCLES'
    except TypeError as e:
        print("engine", e)
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 96
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = -0.75
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'


def frame_box(box, scale=2.0):
    """Point the ortho camera at a px box and size the render to match it exactly."""
    sc = scene(); cam = sc.camera
    x0, y0, x1, y1 = box
    c = W((x0 + x1) / 2, (y0 + y1) / 2)
    cam.location = (c.x, -3.0, c.z)
    w, h = x1 - x0, y1 - y0
    cam.data.ortho_scale = max(w, h) / 1000
    sc.render.resolution_x = round(w * scale)
    sc.render.resolution_y = round(h * scale)
    sc.render.resolution_percentage = 100
    sc.render.pixel_aspect_x = sc.render.pixel_aspect_y = 1


# ---- render passes -----------------------------------------------------------
def _parts(prefix):
    return [o for o in scene().collection.all_objects if o.name.startswith(prefix)]


def _set_cam_vis(objs, visible):
    for o in objs:
        o.visible_camera = visible


def _save(path, fmt='WEBP', quality=88):
    sc = scene()
    s = sc.render.image_settings
    s.file_format = fmt; s.color_mode = 'RGBA'
    if fmt == 'WEBP':
        s.quality = quality
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True, scene=sc.name)
    print("wrote", path)


def render_cabinet(out_dir, samples=96):
    """Cabinet + face + trims. Screen is a shadow catcher so content shows through,
    knob and buttons are camera-invisible but still cast shadows."""
    sc = scene(); sc.cycles.samples = samples; sc.render.film_transparent = True
    knobs = _parts("Knob_") + _parts("Button_")
    glass = sc.objects["TubeGlass"]; win = sc.objects["GlassWindow"]
    _set_cam_vis(knobs, False)
    glass.is_shadow_catcher = True
    win.hide_render = True
    frame_box(CAB)
    _save(os.path.join(out_dir, "tv-cabinet.webp"))
    glass.is_shadow_catcher = False
    win.hide_render = False
    _set_cam_vis(knobs, True)


def render_glass(out_dir, samples=64):
    """Reflections on the tube glass only, on black (composited with mix-blend-mode: screen)."""
    sc = scene(); sc.cycles.samples = samples; sc.render.film_transparent = False
    others = [o for o in sc.collection.all_objects if o.type == 'MESH' and o.name != "TubeGlass"]
    _set_cam_vis(others, False)
    # Only the soft "room window" shows in the glass; the studio lights stay out of it.
    lights = [o for o in sc.collection.all_objects if o.type == 'LIGHT' and o.name != "GlassWindow"]
    for o in lights:
        o.visible_glossy = False
    win = sc.objects["GlassWindow"]; win_energy = win.data.energy
    win.data.energy = 7
    bg = next(n for n in sc.world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Strength'].default_value = 0.06      # faint sheen, lighter toward the top
    gb = next(n for n in sc.objects["TubeGlass"].active_material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    gb.inputs['Roughness'].default_value = 0.22
    frame_box(CRT)
    _save(os.path.join(out_dir, "tv-glass.webp"), quality=85)
    gb.inputs['Roughness'].default_value = 0.06
    bg.inputs['Strength'].default_value = 0.3
    win.data.energy = win_energy
    for o in lights:
        o.visible_glossy = True
    _set_cam_vis(others, True)
    sc.render.film_transparent = True


def render_sprite(out_dir, prefix, center, radius, name, px=256, samples=64):
    """A single control, isolated, front-lit symmetrically so CSS rotation stays believable."""
    sc = scene(); sc.cycles.samples = samples; sc.render.film_transparent = True
    keep = set(_parts(prefix))
    hidden = [o for o in sc.collection.all_objects if o.type == 'MESH' and o not in keep]
    for o in hidden:
        o.hide_render = True
    lights = [o for o in sc.collection.all_objects if o.type == 'LIGHT']
    states = {o: o.hide_render for o in lights}
    for o in lights:
        o.hide_render = True
    # Everything coaxial with the knob axis, so the shading reads the same at any angle:
    # a big diffuse-only fill, and a small disk that only shows up as a centred glint.
    c = W(*center)
    temp = []
    for nm, size, energy, diffuse, glossy in (("SpriteFill", 1.4, 70, True, False),
                                              ("SpriteGlint", 0.16, 2.5, False, True)):
        ld = bpy.data.lights.new(nm, 'AREA'); ld.shape = 'DISK'; ld.size = size; ld.energy = energy
        ob = link(bpy.data.objects.new(nm, ld))
        ob.location = (c.x, -1.6, c.z); ob.rotation_euler = (math.pi / 2, 0, 0)
        ob.visible_diffuse = diffuse; ob.visible_glossy = glossy
        temp.append((ob, ld))
    # flat, even world so reflections have no "up"
    wnt = sc.world.node_tree
    bg = next(n for n in wnt.nodes if n.type == 'BACKGROUND')
    lk = bg.inputs['Color'].links[0]; src = lk.from_socket; wnt.links.remove(lk)
    bg.inputs['Color'].default_value = hexc('#8a8174')
    bg.inputs['Strength'].default_value = 0.7
    box = (center[0] - radius, center[1] - radius, center[0] + radius, center[1] + radius)
    frame_box(box, scale=px / (2 * radius))
    _save(os.path.join(out_dir, name), quality=92)
    wnt.links.new(src, bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.3
    for ob, ld in temp:
        bpy.data.objects.remove(ob, do_unlink=True); bpy.data.lights.remove(ld)
    for o, h in states.items():
        o.hide_render = h
    for o in hidden:
        o.hide_render = False
    # cutters must stay hidden
    for o in sc.collection.all_objects:
        if o.name.startswith("cut_"):
            o.hide_render = True
    frame_box(CAB)


def render_all(out_dir):
    os.makedirs(out_dir, exist_ok=True)
    render_cabinet(out_dir)
    render_glass(out_dir)
    render_sprite(out_dir, "Knob_", KNOB_C, KNOB_R, "tv-knob.webp", px=256)
    render_sprite(out_dir, "Button_0", BTN_CS[0], BTN_R, "tv-button.webp", px=96)


def save_blend(path):
    """Write just the SessionTV scene to its own .blend without saving the open file."""
    bpy.data.libraries.write(path, {scene()}, path_remap='RELATIVE', compress=True)
    print("saved", path)
