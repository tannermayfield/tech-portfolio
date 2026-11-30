"""Build the portfolio room around the SessionTV cabinet, bake its lighting, export a GLB.

Run inside Blender (Scripting tab, or via MCP), with this file's path in __file__:

    P = r"<repo>/room/blender/build_room.py"
    g = {"__file__": P, "__name__": "room"}
    exec(compile(open(P).read(), P, "exec"), g)
    g["build_room"]()                       # (re)creates the "Room" scene
    g["bake_all"](OUT, samples=256)         # bakes RoomBaked + TVBaked, writes PNGs to OUT
    g["export_glb"](OUT + "/room.glb")

or headless:  blender -b -P room/blender/build_room.py -- --all

Coordinates (Blender, Z up, metres). The room spans x -3..3, y -2.7..2.3, z 0..2.8.
The TV stands on four splayed walnut legs near the back wall (y = 2.3) and faces -Y. The TV
is SessionTV's own model (session-tv/blender/build_session_tv.py): 1 layout px = 1 mm,
TV-local X = (px - 640)/1000, Z = (314 - py)/1000, so the camera maths in the web app can
reuse SessionTV's 1280 x 628 desktop layout.

Exported nodes (the web app relies on these names):
    RoomBaked         static room, lighting baked into room_bake      extras: baked
    TVBaked           SessionTV cabinet, baked into tv_bake          extras: baked, object_id
    TVScreen          CRT face, UV 0..1 over SessionTV's .crt box    extras: object_id, screen
    Anchor_sessiontv  layout (640, 314) on the cabinet's front plane; its -Y is the TV front
    Spawn             the visitor's eye;  SpawnTarget  what they look at first
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
STV_PATH = os.path.normpath(os.path.join(HERE, "..", "..", "session-tv", "blender", "build_session_tv.py"))
stv = {"__name__": "session_tv"}
exec(compile(open(STV_PATH).read(), STV_PATH, "exec"), stv)
hexc, new_mat, ramp, mat_plain = stv["hexc"], stv["new_mat"], stv["ramp"], stv["mat_plain"]

SCENE = "Room"
ROOM_X = (-3.0, 3.0); ROOM_Y = (-2.7, 2.3); ROOM_H = 2.8; WALL_T = 0.12
TV_BOTTOM = 0.45                                     # cabinet underside, on its legs
TV_FRONT_Y = 1.61                                    # cabinet front; its back is 5 cm off the wall
TV_ORIGIN = Vector((0.0, TV_FRONT_Y - stv["Y_CAB"], TV_BOTTOM + 0.308))   # cabinet bottom = layout py 622
# splayed legs: tops inset under the cabinet, feet pushed out sideways and front/back
LEG = dict(cab_d=0.64, inset_x=0.15, inset=0.11, splay_x=0.13, splay_front=0.09, splay_back=0.05)
TV_ID = "sessiontv"
WINDOW = dict(y0=-1.3, y1=0.5, z0=0.85, z1=2.25)    # opening in the left wall (x = -3)


# ---- plumbing -----------------------------------------------------------------
def sc():
    return bpy.data.scenes[SCENE]


def col(name):
    c = bpy.data.collections.get(name)
    if not c:
        c = bpy.data.collections.new(name)
        sc().collection.children.link(c)
    return c


def put(ob, collection="Shell"):
    col(collection).objects.link(ob)
    return ob


def box(name, x0, y0, z0, x1, y1, z1, mat, collection="Shell", bevel=0.0):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bm.to_mesh(me); bm.free()
    ob = put(bpy.data.objects.new(name, me), collection)
    ob.location = ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    ob.scale = (x1 - x0, y1 - y0, z1 - z0)
    ob.data.materials.append(mat)
    apply_scale(ob)                                   # Object texture coords are then in metres
    if bevel:
        m = ob.modifiers.new("Bevel", 'BEVEL'); m.width = bevel; m.segments = 4; m.harden_normals = True
        for p in ob.data.polygons: p.use_smooth = True
    return ob


def apply_scale(ob):
    me = ob.data
    me.transform(Matrix.Diagonal((*ob.scale, 1.0)))
    ob.scale = (1, 1, 1)


def cut_box(ob, x0, y0, z0, x1, y1, z1):
    cutter = box("cut_" + ob.name, x0, y0, z0, x1, y1, z1, ob.data.materials[0])
    cutter.hide_render = cutter.hide_viewport = True
    m = ob.modifiers.new("Cut", 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.object = cutter; m.solver = 'EXACT'
    return cutter


# ---- materials ----------------------------------------------------------------
def mat_floor():
    """Pale oak planks, 18 cm wide, staggered."""
    m, nt, b = new_mat("Room_Oak")
    tc = nt.nodes.new('ShaderNodeTexCoord')
    brick = nt.nodes.new('ShaderNodeTexBrick')
    brick.offset = 0.5; brick.offset_frequency = 1
    brick.inputs['Scale'].default_value = 1.0
    brick.inputs['Brick Width'].default_value = 1.2
    brick.inputs['Row Height'].default_value = 0.18
    brick.inputs['Mortar Size'].default_value = 0.0015
    brick.inputs['Color1'].default_value = hexc('#c9a67a')
    brick.inputs['Color2'].default_value = hexc('#b48f62')
    brick.inputs['Mortar'].default_value = hexc('#6e543a')
    nt.links.new(tc.outputs['Object'], brick.inputs['Vector'])
    mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (0.4, 12.0, 1.0)
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    grain = nt.nodes.new('ShaderNodeTexNoise'); grain.inputs['Scale'].default_value = 4.0; grain.inputs['Detail'].default_value = 6.0
    nt.links.new(mp.outputs[0], grain.inputs['Vector'])
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 0.35
    nt.links.new(brick.outputs['Color'], mix.inputs['A'])
    nt.links.new(grain.outputs['Color'], mix.inputs['B'])
    nt.links.new(mix.outputs['Result'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.45
    return m


def mat_rug():
    m, nt, b = new_mat("Room_Rug")
    tc = nt.nodes.new('ShaderNodeTexCoord')
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 90.0; nz.inputs['Detail'].default_value = 4.0
    nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    r = ramp(nt, [(0.35, '#26343c'), (0.65, '#34474f')])
    nt.links.new(nz.outputs['Fac'], r.inputs[0])
    nt.links.new(r.outputs[0], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.95
    return m


def mat_emit(name, colour, strength):
    m, nt, b = new_mat(name)
    b.inputs['Base Color'].default_value = hexc(colour)
    b.inputs['Emission Color'].default_value = hexc(colour)
    b.inputs['Emission Strength'].default_value = strength
    return m


# ---- build ----------------------------------------------------------------------
def reset_scene():
    if SCENE in bpy.data.scenes:
        old = bpy.data.scenes[SCENE]
        for ob in list(old.collection.all_objects):
            bpy.data.objects.remove(ob, do_unlink=True)
        for c in list(old.collection.children_recursive):
            bpy.data.collections.remove(c)
        bpy.data.scenes.remove(old)
    for me in [m for m in bpy.data.meshes if not m.users]:
        bpy.data.meshes.remove(me)
    s = bpy.data.scenes.new(SCENE)
    s.unit_settings.system = 'METRIC'
    bpy.context.window.scene = s
    return s


def add_tv():
    """Copy SessionTV's finished cabinet (modifiers applied) onto the console."""
    stv["build"]()                                   # creates/refreshes the "SessionTV" scene
    src = bpy.data.scenes[stv["SCENE"]]
    bpy.context.window.scene = src
    dg = bpy.context.evaluated_depsgraph_get()
    place = Matrix.Translation(TV_ORIGIN)
    bpy.context.window.scene = sc()
    for ob in src.collection.all_objects:
        if ob.type != 'MESH' or ob.name.startswith("cut_") or ob.name == "TubeGlass":
            continue
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        me.name = "TV_" + ob.name
        copy = put(bpy.data.objects.new("TV_" + ob.name, me), "TV")
        copy.matrix_world = place @ ob.matrix_world
    add_screen()


def add_screen():
    """The CRT face: a gently bulged grid exactly over SessionTV's .crt box, UV 0..1."""
    x0, y0, x1, y1 = stv["CRT"]
    nx, nz = 64, 32
    me = bpy.data.meshes.new("TVScreen")
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    grid = [[bm.verts.new((0, 0, 0)) for _ in range(nx + 1)] for _ in range(nz + 1)]
    for j in range(nz + 1):
        for i in range(nx + 1):
            u, v = i / nx, j / nz
            px, py = x0 + (x1 - x0) * u, y1 - (y1 - y0) * v          # v = 0 at the bottom
            a, b = 2 * u - 1, 2 * v - 1
            bulge = 0.012 * (1 - 0.55 * a * a - 0.45 * b * b)
            grid[j][i].co = stv["W"](px, py) + Vector((0, -0.010 - bulge, 0))
    for j in range(nz):
        for i in range(nx):
            f = bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
            for loop, (ii, jj) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                loop[uv].uv = (ii / nx, jj / nz)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    if me.polygons[0].normal.y > 0:                   # face the viewer (-Y)
        me.flip_normals()
    ob = put(bpy.data.objects.new("TVScreen", me), "Export")
    ob.location = TV_ORIGIN
    ob.data.materials.append(mat_plain("Room_Screen", '#0b0d0c', 0.2))
    ob["object_id"] = TV_ID; ob["screen"] = True


def tv_legs():
    """(name, top, foot) per leg: tops sit inset under the cabinet, feet splay out from its centre."""
    half_w = (stv["CAB"][2] - stv["CAB"][0]) / 2000            # 0.634 m
    back_y = TV_FRONT_Y + LEG["cab_d"]
    legs = []
    for sx, side in ((-1, "L"), (1, "R")):
        for front, ty, fy in ((True, TV_FRONT_Y + LEG["inset"], TV_FRONT_Y + LEG["inset"] - LEG["splay_front"]),
                              (False, back_y - LEG["inset"], back_y - LEG["inset"] + LEG["splay_back"])):
            x = sx * (half_w - LEG["inset_x"])
            legs.append((f"TVLeg_{side}{'F' if front else 'B'}",
                         Vector((x, ty, TV_BOTTOM + 0.01)),             # 1 cm up into the cabinet
                         Vector((x + sx * LEG["splay_x"], fy, 0.0))))
    return legs


def splayed_leg(name, top, foot, wood, brass):
    """A round leg tapering toward the floor along foot->top, capped with a brass sabot."""
    axis = top - foot
    turn = axis.normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()
    def cone(part, r_low, r_high, start, length, mat):
        me = bpy.data.meshes.new(part)
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=r_low, radius2=r_high, depth=length)
        bm.to_mesh(me); bm.free()
        ob = put(bpy.data.objects.new(part, me))
        centre = foot + axis.normalized() * (start + length / 2)
        ob.matrix_world = Matrix.Translation(centre) @ turn
        ob.data.materials.append(mat)
        for p in me.polygons: p.use_smooth = abs(p.normal.z) < 0.9      # flat end caps
        return ob
    cap = 0.045
    cone(name, 0.0135, 0.024, cap, axis.length - cap, wood)
    cone(name + "_Foot", 0.012, 0.0145, 0.0, cap, brass)


# ---- TV controls as separate, pivoted parts (used live in the room) ----------------
# Layout px measured from SessionTV's desktop layout at scale 1 (1280 x 628), like the
# constants in build_session_tv.py. The dial is SessionTV's .dial2: a 152-unit SVG at
# panel zoom .74, centred on the knob; its window is the ±55° band between r 46 and 74.
DIAL_C = (1168.07, 181.43)
DIAL_SCALE = 0.74
DIAL = dict(r_disc=75 * DIAL_SCALE, r_in=46 * DIAL_SCALE, r_out=74 * DIAL_SCALE, half=55.0)
LABELS_BOX = (1111.09, 249.5, 1225.05, 269.5)                # "Menu" / "Settings" captions + their lamps
CONTROL_GROUPS = [                                           # (collection, node, prefix, pivot px, extras, bake size)
    ("CtlKnob", "Ctl_Knob", "TV_Knob_", lambda: stv["KNOB_C"], {"control": "knob-main"}, 512),
    ("CtlMenu", "Ctl_Menu", "TV_Button_0_", lambda: stv["BTN_CS"][0], {"control": "menu"}, 128),
    ("CtlSettings", "Ctl_Settings", "TV_Button_1_", lambda: stv["BTN_CS"][1], {"control": "settings"}, 128),
]


def tv_point(px, py, y):
    """TV-local layout px + depth -> room world position."""
    return TV_ORIGIN + stv["W"](px, py) + Vector((0, y, 0))


def sector(name, c, r0, r1, half_deg, y_front, depth, mat, collection, seg=48):
    """Annular sector (angle from straight up, clockwise on screen) extruded backwards by depth."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    def ring(r, y):
        out = []
        for i in range(seg + 1):
            a = math.radians(-half_deg + 2 * half_deg * i / seg)
            out.append(bm.verts.new(stv["W"](c[0] + r * math.sin(a), c[1] - r * math.cos(a)) + Vector((0, y, 0))))
        return out
    fo, fi, bo, bi = ring(r1, y_front), ring(r0, y_front), ring(r1, y_front + depth), ring(r0, y_front + depth)
    for i in range(seg):
        bm.faces.new((fi[i], fo[i], fo[i + 1], fi[i + 1]))          # front
        bm.faces.new((bi[i + 1], bo[i + 1], bo[i], bi[i]))          # back
        bm.faces.new((fo[i], bo[i], bo[i + 1], fo[i + 1]))          # outer wall
        bm.faces.new((fi[i + 1], bi[i + 1], bi[i], fi[i]))          # inner wall
    bm.faces.new((fi[0], bi[0], bo[0], fo[0]))
    bm.faces.new((fo[seg], bo[seg], bi[seg], fi[seg]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    ob = put(bpy.data.objects.new(name, me), collection)
    ob.location = TV_ORIGIN
    if mat: ob.data.materials.append(mat)
    return ob


def flat(name, outline_px, uv_of, pivot_px, y, mat, collection):
    """A flat face over a px outline at depth y, UVs from uv_of(px, py), origin at the pivot."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    origin = tv_point(*pivot_px, y)
    centre = (sum(p[0] for p in outline_px) / len(outline_px), sum(p[1] for p in outline_px) / len(outline_px))
    cv = bm.verts.new(tv_point(*centre, y) - origin)
    vs = [bm.verts.new(tv_point(*p, y) - origin) for p in outline_px]
    for i in range(len(vs)):
        j = (i + 1) % len(vs)
        f = bm.faces.new((cv, vs[i], vs[j]))
        for loop, p in zip(f.loops, (centre, outline_px[i], outline_px[j])):
            loop[uv].uv = uv_of(*p)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    if me.polygons[0].normal.y > 0: me.flip_normals()                 # face the viewer (-Y)
    ob = put(bpy.data.objects.new(name, me), collection)
    ob.location = origin
    if mat: ob.data.materials.append(mat)
    return ob


def add_controls():
    """Move the knob and buttons out of the cabinet into their own collections, cut the dial
    window, and add the flat display faces (dial disc, dial glass, timer, captions)."""
    tv = col("TV")
    for coll, _node, prefix, _pivot, _extras, _size in CONTROL_GROUPS:
        for ob in [o for o in tv.objects if o.name.startswith(prefix)]:
            tv.objects.unlink(ob); col(coll).objects.link(ob)
    # dial window: cut through the face plate, brass rim around it, red index mark above
    face = bpy.data.objects["TV_FacePlate"]
    d = DIAL
    cutter = sector("cut_DialWindow", DIAL_C, d["r_in"], d["r_out"], d["half"], stv["Y_FACE"] - 0.01, 0.03, None, "TV")
    cutter.hide_render = cutter.hide_viewport = True
    m = face.modifiers.new("DialWindow", 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.object = cutter; m.solver = 'EXACT'
    chrome = mat_plain("Room_DialChrome", '#dedbd3', 0.18, metal=1.0)       # SessionTV's #d2-chrome rim
    rim = sector("TV_DialRim", DIAL_C, d["r_in"] - 1.6, d["r_out"] + 1.6, d["half"] + 1.6, stv["Y_FACE"] - 0.0012, 0.006, chrome, "TV")
    hole = sector("cut_DialRimHole", DIAL_C, d["r_in"], d["r_out"], d["half"], stv["Y_FACE"] - 0.02, 0.04, None, "TV")
    hole.hide_render = hole.hide_viewport = True
    m = rim.modifiers.new("Hole", 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.object = hole; m.solver = 'EXACT'
    red = mat_plain("Room_DialIndex", '#a8281a', 0.4)
    tip = [(76, 7), (72, 2), (80, 2)]                          # SessionTV's index triangle, 152-unit space
    me = bpy.data.meshes.new("TV_DialIndex"); bm = bmesh.new()
    pts = [(DIAL_C[0] + (u - 76) * DIAL_SCALE, DIAL_C[1] + (v - 76) * DIAL_SCALE) for u, v in tip]
    fr = [bm.verts.new(stv["W"](*p) + Vector((0, stv["Y_FACE"] - 0.0014, 0))) for p in pts]
    bk = [bm.verts.new(v.co + Vector((0, 0.001, 0))) for v in fr]
    bm.faces.new(fr); bm.faces.new(list(reversed(bk)))
    for i in range(3): bm.faces.new((fr[i], bk[i], bk[(i + 1) % 3], fr[(i + 1) % 3]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    ob = put(bpy.data.objects.new("TV_DialIndex", me), "TV"); ob.location = TV_ORIGIN; ob.data.materials.append(red)
    # flat display faces, drawn live in the browser
    plain = mat_plain("Room_Display", '#101210', 0.9)
    R = d["r_disc"]
    disc_uv = lambda px, py: ((px - DIAL_C[0]) / (2 * R) + 0.5, (DIAL_C[1] - py) / (2 * R) + 0.5)
    circle_pts = [(DIAL_C[0] + R * math.cos(2 * math.pi * i / 96), DIAL_C[1] + R * math.sin(2 * math.pi * i / 96)) for i in range(96)]
    disc = flat("Ctl_Dial", circle_pts, disc_uv, DIAL_C, -0.007, plain, "Export")
    disc["display"] = "dial"
    # glass over the window: a quad strip between the two arcs (the band is concave)
    y = stv["Y_FACE"] - 0.0006
    origin = tv_point(*DIAL_C, y)
    me = bpy.data.meshes.new("Ctl_DialGlass"); bm = bmesh.new(); uvl = bm.loops.layers.uv.new("UVMap")
    arc = lambda r: [(DIAL_C[0] + r * math.sin(a), DIAL_C[1] - r * math.cos(a))
                     for a in (math.radians(-d["half"] + 2 * d["half"] * i / 32) for i in range(33))]
    outer, inner = arc(d["r_out"]), arc(d["r_in"])
    vo = [bm.verts.new(tv_point(*p, y) - origin) for p in outer]
    vi = [bm.verts.new(tv_point(*p, y) - origin) for p in inner]
    for i in range(32):
        f = bm.faces.new((vi[i], vo[i], vo[i + 1], vi[i + 1]))
        for loop, p in zip(f.loops, (inner[i], outer[i], outer[i + 1], inner[i + 1])):
            loop[uvl].uv = disc_uv(*p)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    if me.polygons[0].normal.y > 0: me.flip_normals()
    glass = put(bpy.data.objects.new("Ctl_DialGlass", me), "Export"); glass.location = origin
    glass.data.materials.append(plain); glass["display"] = "dial-glass"
    x0, y0, x1, y1 = stv["TIMER"]
    box_uv = lambda b: (lambda px, py: ((px - b[0]) / (b[2] - b[0]), (b[3] - py) / (b[3] - b[1])))
    rect = lambda b: [(b[0], b[1]), (b[2], b[1]), (b[2], b[3]), (b[0], b[3])]
    timer = flat("Ctl_Timer", rect(stv["TIMER"]), box_uv(stv["TIMER"]), ((x0 + x1) / 2, (y0 + y1) / 2), -0.0165, plain, "Export")
    for k, v in {"control": "timer", "display": "timer", "object_id": TV_ID}.items(): timer[k] = v
    lb = LABELS_BOX
    labels = flat("Disp_Labels", rect(lb), box_uv(lb), ((lb[0] + lb[2]) / 2, (lb[1] + lb[3]) / 2), stv["Y_FACE"] - 0.0004, plain, "Export")
    labels["display"] = "labels"


def add_shell():
    oak, rug = mat_floor(), mat_rug()
    wall = mat_plain("Room_Wall", '#e8e0d0', 0.85)
    ceiling = mat_plain("Room_Ceiling", '#f1ede5', 0.9)
    trim = stv["mat_cream"]()
    walnut = stv["mat_walnut"]()
    frame = mat_plain("Room_WindowFrame", '#efe9dd', 0.5)
    (x0, x1), (y0, y1), h, t = ROOM_X, ROOM_Y, ROOM_H, WALL_T
    box("Floor", x0, y0, -0.05, x1, y1, 0.0, oak)
    box("Ceiling", x0, y0, h, x1, y1, h + 0.05, ceiling)
    box("WallBack", x0, y1, 0, x1, y1 + t, h, wall)
    box("WallFront", x0, y0 - t, 0, x1, y0, h, wall)
    box("WallRight", x1, y0, 0, x1 + t, y1, h, wall)
    left = box("WallLeft", x0 - t, y0, 0, x0, y1, h, wall)
    w = WINDOW
    cut_box(left, x0 - t - 0.05, w["y0"], w["z0"], x0 + 0.05, w["y1"], w["z1"])
    # window: frame, a sill and a mullion
    ft = 0.05
    box("WindowFrameTop", x0 - t, w["y0"], w["z1"] - ft, x0 + 0.01, w["y1"], w["z1"], frame)
    box("WindowFrameBottom", x0 - t, w["y0"], w["z0"], x0 + 0.01, w["y1"], w["z0"] + ft, frame)
    box("WindowFrameA", x0 - t, w["y0"], w["z0"], x0 + 0.01, w["y0"] + ft, w["z1"], frame)
    box("WindowFrameB", x0 - t, w["y1"] - ft, w["z0"], x0 + 0.01, w["y1"], w["z1"], frame)
    mid = (w["y0"] + w["y1"]) / 2
    box("WindowMullion", x0 - t, mid - 0.02, w["z0"], x0 - t + 0.04, mid + 0.02, w["z1"], frame)
    box("WindowSill", x0 - 0.02, w["y0"] - 0.06, w["z0"] - 0.03, x0 + 0.09, w["y1"] + 0.06, w["z0"], frame)
    # baseboards
    bb = 0.09
    box("BaseBack", x0, y1 - 0.015, 0, x1, y1, bb, trim)
    box("BaseFront", x0, y0, 0, x1, y0 + 0.015, bb, trim)
    box("BaseRight", x1 - 0.015, y0, 0, x1, y1, bb, trim)
    box("BaseLeft", x0, y0, 0, x0 + 0.015, y1, bb, trim)
    # rug in front of the TV
    box("Rug", -1.3, -0.9, 0.0, 1.3, 1.1, 0.012, rug, bevel=0.004)
    # the TV stands on four splayed, tapered walnut legs with brass feet
    brass = mat_plain("Room_Brass", '#b8904f', 0.3, metal=1.0)
    for name, top, foot in tv_legs():
        splayed_leg(name, top, foot, walnut, brass)
    # daylight behind the window (seen through it, and lights the room)
    sky = mat_emit("Room_Sky", '#cfe0ee', 2.5)
    plane = box("Sky", x0 - t - 1.2, w["y0"] - 1.5, w["z0"] - 1.0, x0 - t - 1.19, w["y1"] + 1.5, w["z1"] + 1.0, sky, collection="Lights")


def add_lights():
    s = sc()
    world = bpy.data.worlds.get("Room_World") or bpy.data.worlds.new("Room_World")
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = hexc('#d9dde0'); bg.inputs['Strength'].default_value = 0.15
    s.world = world

    def light(name, kind, loc, energy, colour, **kw):
        data = bpy.data.lights.new(name, kind); data.energy = energy; data.color = hexc(colour)[:3]
        for k, v in kw.items(): setattr(data, k, v)
        ob = put(bpy.data.objects.new(name, data), "Lights"); ob.location = loc
        return ob

    sun = light("Sun", 'SUN', (-6, -1, 5), 3.0, '#fff1dc', angle=math.radians(4))
    sun.rotation_euler = (Vector((0, 0, 0)) - Vector((-6, -1, 5))).to_track_quat('-Z', 'Y').to_euler()
    window = light("WindowFill", 'AREA', (ROOM_X[0] + 0.05, -0.4, 1.55), 90, '#e6eef5', shape='RECTANGLE', size=1.8, size_y=1.4)
    window.rotation_euler = (0, math.radians(90), 0)             # faces +X into the room
    lamp = light("CeilingLamp", 'AREA', (0, -0.2, ROOM_H - 0.02), 90, '#ffe2bd', shape='DISK', size=0.9)
    lamp.rotation_euler = (0, 0, 0)                               # faces down
    tvfill = light("TVKey", 'AREA', (0.6, -0.8, 1.9), 25, '#fff4e4', size=0.8)
    tvfill.rotation_euler = (TV_ORIGIN - Vector((0.6, -0.8, 1.9))).to_track_quat('-Z', 'Y').to_euler()


def add_empties():
    def empty(name, loc):
        ob = put(bpy.data.objects.new(name, None), "Export"); ob.location = loc; ob.empty_display_size = 0.1
        return ob
    empty("Anchor_" + TV_ID, Vector((0, TV_FRONT_Y, TV_ORIGIN.z)))     # layout (640, 314), cabinet front
    empty("Spawn", Vector((0.0, -2.0, 1.45)))
    empty("SpawnTarget", Vector((0.0, TV_FRONT_Y, TV_ORIGIN.z + 0.05)))


def setup_render(samples=256):
    s = sc()
    s.render.engine = 'CYCLES'
    s.cycles.samples = samples
    s.cycles.use_denoising = False
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('OPTIX', 'CUDA', 'HIP', 'METAL', 'ONEAPI'):
            try:
                prefs.compute_device_type = kind; prefs.get_devices()
                if any(d.type == kind for d in prefs.devices):
                    for d in prefs.devices: d.use = d.type == kind
                    s.cycles.device = 'GPU'; break
            except TypeError:
                continue
    except Exception:
        pass
    s.view_settings.view_transform = 'Standard'
    s.view_settings.look = 'None'
    s.view_settings.exposure = -0.35
    cam_data = bpy.data.cameras.get("Room_Cam") or bpy.data.cameras.new("Room_Cam")
    cam_data.lens_unit = 'FOV'; cam_data.angle = math.radians(50)
    cam = bpy.data.objects.get("Room_Cam") or put(bpy.data.objects.new("Room_Cam", cam_data), "Lights")
    sp, tg = bpy.data.objects["Spawn"].location, bpy.data.objects["SpawnTarget"].location
    cam.location = sp; cam.rotation_euler = (tg - sp).to_track_quat('-Z', 'Y').to_euler()
    s.camera = cam
    s.render.resolution_x, s.render.resolution_y = 1440, 900


def build_room():
    reset_scene()
    add_tv()
    add_controls()
    add_shell()
    add_lights()
    add_empties()
    setup_render()
    print("room built:", len(sc().collection.all_objects), "objects")


# ---- bake ------------------------------------------------------------------------
def _select(objs):
    bpy.context.window.scene = sc()                   # SessionTV's build switches scenes
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objs: ob.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def _realize(objs):
    """Apply modifiers so every object is plain mesh data."""
    for ob in objs:
        _select([ob])
        for m in list(ob.modifiers):
            bpy.ops.object.modifier_apply(modifier=m.name)
        for i in reversed(range(len(ob.material_slots))):        # booleans leave empty slots
            if ob.material_slots[i].material is None:
                ob.active_material_index = i
                bpy.ops.object.material_slot_remove()


def _unwrap(objs):
    for ob in objs:
        if "Bake" not in ob.data.uv_layers:
            ob.data.uv_layers.new(name="Bake")
        ob.data.uv_layers.active = ob.data.uv_layers["Bake"]
    _select(objs)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004, area_weight=1.0, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode='OBJECT')


def _bake_group(objs, image_name, out_dir, size, margin=8):
    img = bpy.data.images.get(image_name)
    if img: bpy.data.images.remove(img)
    img = bpy.data.images.new(image_name, size, size, float_buffer=True)
    nodes = []
    for mat in {slot.material for ob in objs for slot in ob.material_slots if slot.material}:
        n = mat.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img
        mat.node_tree.nodes.active = n; nodes.append((mat, n))
    _select(objs)
    s = sc()
    s.render.bake.margin = margin
    s.render.bake.use_clear = True
    bpy.ops.object.bake(type='COMBINED', pass_filter={'DIRECT', 'INDIRECT', 'DIFFUSE', 'GLOSSY', 'TRANSMISSION', 'EMIT'})
    for mat, n in nodes: mat.node_tree.nodes.remove(n)
    path = os.path.join(out_dir, image_name + ".png")
    s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_depth = '8'
    img.save_render(path, scene=s)                    # applies the Standard view transform -> sRGB
    baked = bpy.data.images.load(path, check_existing=False); baked.name = image_name + "_png"
    return baked


def _join(objs, name, image, extras):
    _select(objs)
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = ob.data.name = name
    for uv in [l for l in ob.data.uv_layers if l.name != "Bake"]:
        ob.data.uv_layers.remove(uv)
    mat, nt, bsdf = new_mat("Baked_" + name)
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = image
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 1.0
    ob.data.materials.clear(); ob.data.materials.append(mat)
    for k, v in extras.items(): ob[k] = v
    for c in list(ob.users_collection): c.objects.unlink(ob)
    put(ob, "Export")
    return ob


def _reuse(image_name, out_dir):
    """An earlier bake of the same geometry (smart UV projection is deterministic)."""
    img = bpy.data.images.load(os.path.join(out_dir, image_name + ".png"), check_existing=False)
    img.name = image_name + "_png"
    return img


def bake_all(out_dir, samples=256, room_size=4096, tv_size=2048, reuse=()):
    """reuse: image names ("room_bake", "tv_bake") to take from out_dir instead of baking
    again, e.g. to re-bake only the controls in a minute instead of the room in twenty."""
    os.makedirs(out_dir, exist_ok=True)
    setup_render(samples)
    # faces drawn live in the browser (mostly see-through) must not shadow what is behind them
    for name in ("Ctl_Timer", "Ctl_DialGlass", "Disp_Labels"):
        bpy.data.objects[name].hide_render = True
    groups = [("room_bake", "Shell", room_size, "RoomBaked", {"baked": True}),
              ("tv_bake", "TV", tv_size, "TVBaked", {"baked": True, "object_id": TV_ID})]
    for image_name, collection, size, name, extras in groups:
        objs = [ob for ob in col(collection).objects if ob.type == 'MESH' and not ob.name.startswith("cut_")]
        _realize(objs)
        _unwrap(objs)
        img = _reuse(image_name, out_dir) if image_name in reuse else _bake_group(objs, image_name, out_dir, size)
        _join(objs, name, img, extras)
        print("baked", name, len(objs), "objects ->", image_name)
    for coll, node, _prefix, pivot, extras, size in CONTROL_GROUPS:
        objs = [ob for ob in col(coll).objects if ob.type == 'MESH']
        _realize(objs)
        _unwrap(objs)
        restore = _axis_light(pivot()) if node == "Ctl_Knob" else None
        name = node.lower() + "_bake"
        img = _reuse(name, out_dir) if name in reuse else _bake_group(objs, name, out_dir, size, margin=4)
        if restore: restore()
        ob = _join(objs, node, img, {**extras, "object_id": TV_ID})
        _set_origin(ob, tv_point(*pivot(), stv["Y_FACE"]))
        print("baked", node, len(objs), "objects")
    for ob in [o for o in sc().collection.all_objects if o.name.startswith("cut_")]:
        bpy.data.objects.remove(ob, do_unlink=True)
    for name in ("Ctl_Timer", "Ctl_DialGlass", "Disp_Labels"):
        bpy.data.objects[name].hide_render = False


def _set_origin(ob, p):
    mw = ob.matrix_world.copy()
    ob.data.transform(mw)
    ob.matrix_world = Matrix.Identity(4)
    ob.data.transform(Matrix.Translation(-p))
    ob.location = p


AXIS_LIGHTS = dict(count=6, radius=0.22, distance=0.30, energy=1.2)


def _axis_light(pivot_px):
    """For a part that turns in place (spec §9): six small lights evenly spaced around its
    axis, plus the world. The knob only rests at multiples of 120°, which map that ring of
    lights onto itself, so its highlights look the same at every stop. Returns undo."""
    hidden = [o for o in col("Lights").objects if o.type == 'LIGHT' and not o.hide_render]
    for o in hidden: o.hide_render = True
    a = AXIS_LIGHTS
    added = []
    for i in range(a["count"]):
        t = 2 * math.pi * i / a["count"]
        data = bpy.data.lights.new(f"AxisKey{i}", 'POINT'); data.energy = a["energy"]; data.shadow_soft_size = 0.03
        data.color = hexc('#fff1dc')[:3]
        ob = put(bpy.data.objects.new(f"AxisKey{i}", data), "Lights")
        ob.location = tv_point(*pivot_px, -a["distance"]) + Vector((a["radius"] * math.cos(t), 0, a["radius"] * math.sin(t)))
        added.append((ob, data))
    def restore():
        for ob, data in added: bpy.data.objects.remove(ob, do_unlink=True); bpy.data.lights.remove(data)
        for o in hidden: o.hide_render = False
    return restore


def export_glb(path):
    names = ["RoomBaked", "TVBaked", "TVScreen", "Anchor_" + TV_ID, "Spawn", "SpawnTarget",
             "Ctl_Knob", "Ctl_Menu", "Ctl_Settings", "Ctl_Timer", "Ctl_Dial", "Ctl_DialGlass", "Disp_Labels"]
    _select([bpy.data.objects[n] for n in names])
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, use_active_scene=True, export_extras=True,
                              export_yup=True, export_apply=True, export_lights=False, export_cameras=False,
                              export_image_format='AUTO', export_materials='EXPORT')
    print("exported", path)


if __name__ == "__main__" and "--all" in sys.argv:
    out = os.path.join(HERE, "out")
    build_room(); bake_all(out); export_glb(os.path.join(out, "room.glb"))
