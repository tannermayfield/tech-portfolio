"""Build the portfolio room around the SessionTV cabinet, bake its lighting, export a GLB.

Run inside Blender (Scripting tab, or via MCP), with this file's path in __file__:

    P = r"<repo>/room/blender/build_room.py"
    g = {"__file__": P, "__name__": "room"}
    exec(compile(open(P).read(), P, "exec"), g)
    g["build_room"]()                       # (re)creates the "Room" scene
    g["bake_all"](OUT, samples=256)         # bakes RoomBaked + TVBaked, writes PNGs to OUT
    g["export_glb"](OUT + "/room.glb")

or headless:  blender -b -P room/blender/build_room.py -- --all

Coordinates (Blender, Z up, metres). The room spans x -3.6..3.6, y -3.4..2.3, z 0..2.8.
The TV stands on four splayed walnut legs near the back wall (y = 2.3) and faces -Y. The TV
is SessionTV's own model (session-tv/blender/build_session_tv.py): 1 layout px = 1 mm,
TV-local X = (px - 640)/1000, Z = (314 - py)/1000, so the camera maths in the web app can
reuse SessionTV's 1280 x 628 desktop layout.

Exported nodes (the web app relies on these names):
    RoomBaked, TrimBaked, WallsBaked, ArtBaked, DecorBaked*, GlobeBaked  static room and furnishings               extras: baked
                      (base colour = daylight bake, emissive = lamplight bake; the app blends them)
    Clock_Hour, Clock_Minute  the wall clock's hands, pivot at the centre   extras: clock
    TVBaked           SessionTV cabinet, baked into tv_bake          extras: baked, object_id
    Ctl_*, TVHardware the TV's knob, buttons, trim and antennas: real materials, lit live (hardware.py)
    TVScreen          CRT face, UV 0..1 over SessionTV's .crt box    extras: object_id, screen
    Anchor_sessiontv  layout (640, 314) on the cabinet's front plane; its -Y is the TV front
    Spawn             the visitor's eye, in the middle of the room;  SpawnTarget  what they look at first (the TV)
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
STV_PATH = os.path.normpath(os.path.join(HERE, "..", "..", "session-tv", "blender", "build_session_tv.py"))
stv = {"__name__": "session_tv"}
exec(compile(open(STV_PATH).read(), STV_PATH, "exec"), stv)
hexc, new_mat, ramp, mat_plain = stv["hexc"], stv["new_mat"], stv["ramp"], stv["mat_plain"]

SCENE = "Room"
ROOM_X = (-3.6, 3.6); ROOM_Y = (-3.4, 2.3); ROOM_H = 2.8; WALL_T = 0.12
TV_BOTTOM = 0.45                                     # cabinet underside, on its legs
TV_FRONT_Y = 1.61                                    # cabinet front; its back is 5 cm off the wall
TV_ORIGIN = Vector((0.0, TV_FRONT_Y - stv["Y_CAB"], TV_BOTTOM + 0.308))   # cabinet bottom = layout py 622
# splayed legs: tops inset under the cabinet, feet pushed out sideways and front/back
LEG = dict(cab_d=0.64, inset_x=0.15, inset=0.11, splay_x=0.13, splay_front=0.09, splay_back=0.05)
TV_ID = "sessiontv"
# the opening onto the beach: along Y in the left wall
LEFT_WINDOW = dict(a0=-0.35, a1=1.75, z0=0.85, z1=2.25)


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
    """Cut the dial window and add the flat display faces (dial disc, dial glass, timer, captions)."""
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
    disc = flat("Ctl_Dial", circle_pts, disc_uv, DIAL_C, stv["Y_FACE"] + 0.0026, plain, "Export")      # shallow: just behind the face plate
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
    wall = mat_plain("Room_Wall", '#ecebe4', 0.85)
    ceiling = mat_plain("Room_Ceiling", '#f1ede5', 0.9)
    trim = stv["mat_cream"]()
    walnut = stv["mat_walnut"]()
    frame = mat_plain("Room_WindowFrame", '#efe9dd', 0.5)
    (x0, x1), (y0, y1), h, t = ROOM_X, ROOM_Y, ROOM_H, WALL_T
    box("Floor", x0, y0, -0.05, x1, y1, 0.0, oak)
    box("Ceiling", x0, y0, h, x1, y1, h + 0.05, ceiling, "Walls")
    box("WallBack", x0, y1, 0, x1, y1 + t, h, wall, "Walls")
    box("WallFront", x0, y0 - t, 0, x1, y0, h, wall, "Walls")
    box("WallRight", x1, y0, 0, x1 + t, y1, h, wall, "Walls")
    left = box("WallLeft", x0 - t, y0, 0, x0, y1, h, wall, "Walls")
    def window(tag, w, wall_ob, at):
        """Frame, a middle divider and a sill round an opening; at(a, z, d) maps along-wall, up, outward."""
        def bar(name, a0, a1, z0, z1, d0, d1):
            p, q = at(a0, z0, d0), at(a1, z1, d1)
            box(name, *[min(u, v) for u, v in zip(p, q)], *[max(u, v) for u, v in zip(p, q)], frame)
        p, q = at(w["a0"], w["z0"], -0.05), at(w["a1"], w["z1"], t + 0.05)
        cut_box(wall_ob, *[min(u, v) for u, v in zip(p, q)], *[max(u, v) for u, v in zip(p, q)])
        f = 0.06
        bar(f"Win{tag}Top", w["a0"], w["a1"], w["z1"] - f, w["z1"], -0.015, t); bar(f"Win{tag}Bottom", w["a0"], w["a1"], w["z0"], w["z0"] + f, -0.015, t)
        bar(f"Win{tag}A", w["a0"], w["a0"] + f, w["z0"] + f, w["z1"] - f, -0.015, t); bar(f"Win{tag}B", w["a1"] - f, w["a1"], w["z0"] + f, w["z1"] - f, -0.015, t)
        mid = (w["a0"] + w["a1"]) / 2                                  # one upright divider; the glass is drawn live (glass.js)
        bar(f"Win{tag}Mullion", mid - 0.022, mid + 0.022, w["z0"] + f, w["z1"] - f, 0.03, 0.08)
        bar(f"Win{tag}Sill", w["a0"] - 0.07, w["a1"] + 0.07, w["z0"] - 0.035, w["z0"], -0.10, 0.02)
    window("Left", LEFT_WINDOW, left, lambda a, z, d: (x0 - d, a, z))
    # baseboards
    bb = 0.09
    box("BaseBack", x0, y1 - 0.015, 0, x1, y1, bb, trim)
    box("BaseFront", x0, y0, 0, -0.53, y0 + 0.015, bb, trim)                 # stops at the door's casing (furnish.py door)
    box("BaseFront2", 0.53, y0, 0, x1, y0 + 0.015, bb, trim)
    box("BaseRight", x1 - 0.015, y0, 0, x1, y1, bb, trim)
    box("BaseLeft", x0, y0, 0, x0 + 0.015, y1, bb, trim)
    # rug between the sofa and the TV
    box("Rug", -1.15, -1.50, 0.0, 1.15, 1.10, 0.004, rug)
    # the TV stands on four splayed, tapered walnut legs with brass feet
    brass = mat_plain("Room_Brass", '#b8904f', 0.3, metal=1.0)
    for name, top, foot in tv_legs():
        splayed_leg(name, top, foot, walnut, brass)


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

    # two lighting setups, baked separately and blended live: the sky through the windows, and
    # lamplight. No sun disc: its patch would sit still while the app's sun crosses the sky.
    (x0, x1), (y0, y1) = ROOM_X, ROOM_Y
    lw = LEFT_WINDOW
    o = light("DayLeft", 'AREA', (x0 - 0.9, (lw["a0"] + lw["a1"]) / 2, 1.75), 250, '#f1f5f8', shape='RECTANGLE', size=2.2, size_y=3.4)
    o.rotation_euler = (0, math.radians(-90), 0)                  # into the room (+X), from well outside so nothing near the window burns out
    light("DayBounce", 'AREA', (0.4, -0.6, ROOM_H - 0.02), 108, '#fdfaf4', shape='DISK', size=3.4)
    o = light("DayFront", 'AREA', (0.5, y0 + 0.15, 1.9), 58, '#fdfaf4', shape='RECTANGLE', size=4.0, size_y=1.4)
    o.rotation_euler = (math.radians(90), 0, 0)                   # from behind the visitor (+Y)
    light("NightPendant", 'AREA', (0, -0.1, ROOM_H - 0.77), 78, '#ffd2a0', shape='DISK', size=0.42)
    light("NightBulb", 'POINT', (0, -0.1, ROOM_H - 0.60), 16, '#ffcf93', shadow_soft_size=0.06)      # inside the shade: lights it and the ceiling
    light("NightGlow", 'AREA', (0, -0.6, ROOM_H - 0.03), 20, '#ffd9ae', shape='DISK', size=3.0)
    light("NightDesk", 'POINT', (1.90, -3.18, 1.09), 11, '#ffd7a0', shadow_soft_size=0.05)
    light("NightBed", 'AREA', (-2.5, -2.1, ROOM_H - 0.05), 10, '#ffd9ae', shape='DISK', size=1.4)
    for tag, y in (("L", -3.255), ("R", -0.965)):                     # the nightstand lamps (furnish.py LAMP_BULB), just under their bulbs
        light("NightLamp" + tag, 'POINT', (-3.455, y, 1.04), 6, '#ffc98a', shadow_soft_size=0.04)
    o = light("NightMoon", 'AREA', (x0 - 0.02, (lw["a0"] + lw["a1"]) / 2, 1.55), 5, '#8fb0e6', shape='RECTANGLE', size=1.3, size_y=2.0)
    o.rotation_euler = (0, math.radians(-90), 0)
    use_lights("Day")


def use_lights(which):
    for o in col("Lights").objects:
        if o.type == 'LIGHT' and o.name.startswith(("Day", "Night")): o.hide_render = not o.name.startswith(which)
    for name, colour, night in (("F_rattan", '#e8a257', 0.42), ("F_bulb", '#ffe2b0', 5.0), ("F_lampshade", '#ffd39a', 0.55)):      # the ceiling light really turns on
        m = bpy.data.materials.get(name)
        if m:
            b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
            b.inputs['Emission Color'].default_value = hexc(colour); b.inputs['Emission Strength'].default_value = 0.0 if which == "Day" else night
    bg = next(n for n in sc().world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Strength'].default_value = 0.22 if which == "Day" else 0.015


exec(compile(open(os.path.join(HERE, 'hardware.py'), encoding='utf8').read(), os.path.join(HERE, 'hardware.py'), 'exec'), globals())
exec(compile(open(os.path.join(HERE, 'furnish.py'), encoding='utf8').read(), os.path.join(HERE, 'furnish.py'), 'exec'), globals())


def add_empties():
    def empty(name, loc):
        ob = put(bpy.data.objects.new(name, None), "Export"); ob.location = loc; ob.empty_display_size = 0.1
        return ob
    empty("Anchor_" + TV_ID, Vector((0, TV_FRONT_Y, TV_ORIGIN.z)))     # layout (640, 314), cabinet front
    empty("Spawn", Vector((0.0, (ROOM_Y[0] + ROOM_Y[1]) / 2, 1.45)))          # the middle of the room: the visitor turns all the way round
    empty("SpawnTarget", Vector((0.0, TV_FRONT_Y, 1.45)))                       # level, straight at the TV (the app sets the tilt)


def setup_render(samples=256):
    s = sc()
    s.render.engine = 'CYCLES'
    s.cycles.samples = samples
    s.cycles.use_denoising = False
    s.cycles.sample_clamp_indirect = 1.5; s.cycles.sample_clamp_direct = 6.0      # no fireflies
    s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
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
    build_hardware()
    add_shell()
    furnish()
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


def _unwrap(objs, island=0.0008):
    for ob in objs:
        if "Bake" not in ob.data.uv_layers:
            ob.data.uv_layers.new(name="Bake")
        ob.data.uv_layers.active_index = ob.data.uv_layers.find("Bake")      # (assigning .active left the globe's own map active)
        ob.data.uv_layers["Bake"].active_render = True
    _select(objs)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=island, area_weight=1.0, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode='OBJECT')


def _bake_group(objs, image_name, out_dir, size, margin=8, shrink=False):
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
    if size > 1000 and not image_name.startswith(("tv_", "art_", "trim_")): denoise(path)      # the TV is seen close up: its grille cloth must stay crisp
    if shrink:                                        # baked at full size, stored at half (see bake_all)
        small = bpy.data.images.load(path, check_existing=False); small.scale(size // 2, size // 2)
        small.filepath_raw = path; small.file_format = 'PNG'; small.save(); bpy.data.images.remove(small)
    baked = bpy.data.images.load(path, check_existing=False); baked.name = image_name + "_png"
    return baked


def _join(objs, name, image, extras, night=None):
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
    if night:                                          # travels as the emissive texture; the app blends the two
        tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = night
        nt.links.new(tn.outputs['Color'], bsdf.inputs['Emission Color']); bsdf.inputs['Emission Strength'].default_value = 1.0
    ob.data.materials.clear(); ob.data.materials.append(mat)
    for k, v in extras.items(): ob[k] = v
    for c in list(ob.users_collection): c.objects.unlink(ob)
    put(ob, "Export")
    return ob


def denoise(path):
    """Run a saved bake through Blender's denoiser (compositor) in place."""
    img = bpy.data.images.load(path, check_existing=False)
    d = bpy.data.scenes.new("Denoise"); tree = bpy.data.node_groups.new("Denoise", 'CompositorNodeTree')
    tree.interface.new_socket("Image", in_out='OUTPUT', socket_type='NodeSocketColor')
    a, n, o = (tree.nodes.new(k) for k in ('CompositorNodeImage', 'CompositorNodeDenoise', 'NodeGroupOutput'))
    a.image = img
    tree.links.new(a.outputs[0], n.inputs[0]); tree.links.new(n.outputs[0], o.inputs[0])
    d.compositing_node_group = tree
    d.render.resolution_x, d.render.resolution_y, d.render.resolution_percentage = img.size[0], img.size[1], 100
    d.render.engine = 'BLENDER_WORKBENCH'
    d.camera = bpy.data.objects.new("DenoiseCam", bpy.data.cameras.new("DenoiseCam")); d.collection.objects.link(d.camera)
    d.view_settings.view_transform = 'Standard'; d.view_settings.look = 'None'
    d.render.image_settings.file_format = 'PNG'; d.render.image_settings.color_mode = 'RGB'; d.render.filepath = path
    bpy.ops.render.render(write_still=True, scene=d.name)
    cam = d.camera; bpy.data.scenes.remove(d); bpy.data.objects.remove(cam); bpy.data.node_groups.remove(tree); bpy.data.images.remove(img)
    bpy.context.window.scene = sc()


def _layout(objs, image_name, out_dir, load):
    """Save or reload a group's bake layout. Smart UV packing is NOT repeatable between runs,
    so a reused bake must come with the exact UVs it was baked on."""
    import numpy as np
    path = os.path.join(out_dir, image_name + "_uv.npz")
    if load:
        saved = np.load(path)
        for ob in objs:
            flat, layer = saved[ob.name], ob.data.uv_layers["Bake"]
            assert len(flat) == 2 * len(layer.data), f"{ob.name} changed since its bake: re-bake {image_name}"
            layer.data.foreach_set("uv", flat)
    else:
        out = {}
        for ob in objs:
            layer = ob.data.uv_layers["Bake"]; flat = np.empty(2 * len(layer.data), dtype=np.float32); layer.data.foreach_get("uv", flat); out[ob.name] = flat
        np.savez_compressed(path, **out)


def _reuse(image_name, out_dir):
    """An earlier bake of the same geometry. Only valid with the layout saved beside it (_layout)."""
    img = bpy.data.images.load(os.path.join(out_dir, image_name + ".png"), check_existing=False)
    img.name = image_name + "_png"
    return img


def _copy_uv(ob):
    src, dst = ob.data.uv_layers["Map"].data, ob.data.uv_layers["Bake"].data
    for i in range(len(src)): dst[i].uv = src[i].uv


def _inner_faces(objs):
    """Keep only the faces that line the room (the window's reveal is under its frame)."""
    planes = ((0, ROOM_X[0], 1), (0, ROOM_X[1], -1), (1, ROOM_Y[0], 1), (1, ROOM_Y[1], -1), (2, ROOM_H, -1))
    for ob in objs:
        bm = bmesh.new(); bm.from_mesh(ob.data); drop = []
        for f in bm.faces:
            c = ob.matrix_world @ f.calc_center_median()
            if not any(abs(c[k] - at) < 1e-3 and f.normal[k] * s > .9 for k, at, s in planes): drop.append(f)
        bmesh.ops.delete(bm, geom=drop, context='FACES'); bm.to_mesh(ob.data); bm.free()


def _drop_hidden(objs):
    """Faces nobody can see (under the floor, against a wall, outside) only starve the visible ones of texture."""
    (x0, x1), (y0, y1) = ROOM_X, ROOM_Y
    for ob in objs:
        bm = bmesh.new(); bm.from_mesh(ob.data); drop = []; turn = ob.matrix_world.to_3x3()
        for f in bm.faces:
            c, n = ob.matrix_world @ f.calc_center_median(), (turn @ f.normal).normalized()
            if c.z < -1e-3 or (ob.name == "Rug" and n.z < .9) or (c.z < 1e-3 and n.z < -.9) or (c.x < x0 + 1e-3 and n.x < -.9) or (c.x > x1 - 1e-3 and n.x > .9) or (c.y < y0 + 1e-3 and n.y < -.9) or (c.y > y1 - 1e-3 and n.y > .9): drop.append(f)
        bmesh.ops.delete(bm, geom=drop, context='FACES'); bm.to_mesh(ob.data); bm.free()


def _merged(objs, name):
    """One mesh per group bakes many times faster than hundreds, and no object's margin lands on another's texels.
    Objects hidden from reflections stay apart."""
    keep = [o for o in objs if not o.visible_glossy]; rest = [o for o in objs if o.visible_glossy]
    out = []
    for part, tag in ((rest, "_src"), (keep, "_srcq")):
        if not part: continue
        _select(part); bpy.ops.object.join(); ob = bpy.context.view_layer.objects.active; ob.name = name + tag; out.append(ob)
        for k in [l for l in ob.data.uv_layers if l.name != "Bake"]: ob.data.uv_layers.remove(k)
    return out


# Every empty texel round an island takes the colour of the island's edge, all the way out: a thin margin left the
# black of the cleared image next to the edges, and mipmaps pulled it in as dark seams (the ceiling's edge and the
# window at night). A margin this wide is only safe because each group bakes as one mesh (bake_all, _merged).
MARGIN = 32
# The gap smart_project leaves between the furnishings' islands, as a fraction of the texture. At 0.0008 islands sat
# 1.6 texels apart in the half-size night bakes, and filtering and mipmaps mixed a neighbour into thin faces (bright
# blue along the server rack's drawer lips and the desk's legs at night); 0.0025 is 5 night texels.
ISLAND = 0.0025


def bake_all(out_dir, samples=256, room_size=4096, tv_size=4096, reuse=()):
    """reuse: image names ("room_bake", "tv_bake") to take from out_dir instead of baking
    again, e.g. to re-bake only the controls in a minute instead of the room in twenty."""
    os.makedirs(out_dir, exist_ok=True)
    setup_render(samples)
    # faces drawn live in the browser, and the clock's moving hands, must not leave shadows in the bake
    for name in ("Ctl_Timer", "Ctl_DialGlass", "Disp_Labels", "Clock_Hour", "Clock_Minute"):
        bpy.data.objects[name].hide_render = True
    for ob in list(col("Shell").objects):                             # narrow strips: their own, finer texture
        if ob.name.startswith(("Win", "Base", "TVLeg", "Door")): col("Shell").objects.unlink(ob); put(ob, "Trim")
    groups = [("trim_bake", "Trim", 2048, "TrimBaked", {"baked": True}),
              ("room_bake", "Shell", 3072, "RoomBaked", {"baked": True}),
              ("walls_bake", "Walls", 2048, "WallsBaked", {"baked": True}),          # alone, so it can be stored without block artefacts
              ("decorb_bake", "DecorB", room_size, "DecorBakedB", {"baked": True}),
              ("decorl_bake", "DecorL", room_size, "DecorBakedL", {"baked": True}),
              ("decorr_bake", "DecorR", room_size, "DecorBakedR", {"baked": True}),
              ("art_bake", "Art", 2048, "ArtBaked", {"baked": True}),
              ("tv_bake", "TV", tv_size, "TVBaked", {"baked": True, "object_id": TV_ID})]
    done = []
    for image_name, collection, size, name, extras in groups:        # everything is realized before anything is baked
        objs = [ob for ob in col(collection).objects if ob.type == 'MESH' and not ob.name.startswith("cut_")]
        _realize(objs)
        if collection == "Walls": _inner_faces(objs)
        if collection in ("Shell", "Trim"): _drop_hidden(objs)
        _unwrap(objs, 0.008 if collection == "Shell" else 0.006 if collection in ("Walls", "Trim") else 0.003 if collection == "TV" else ISLAND)
        if collection == "Art":                                      # prints bake onto their own cells of the atlas
            for ob in objs: _copy_uv(ob)
        ball = bpy.data.objects.get("GlobeBall")
        if ball in objs:                                             # the globe bakes onto its own map's layout, in its own texture
            objs.remove(ball)
            _copy_uv(ball)
            done.append(("globe_bake", [ball], 2048, "GlobeBaked", {"baked": True}))
        done.append((image_name, objs, size, name, extras))
    baked = []
    for image_name, objs, size, name, extras in done:
        imgs, load = [], image_name in reuse
        # Baked as one mesh: Blender bakes each selected object in turn and draws its margin over texels the others
        # already wrote, so with islands a few texels apart a neighbour's margin painted over a door panel's foot at
        # night. One object's margin only fills empty texels. (A reused bake keeps the layout it was baked with.)
        if name not in ("ArtBaked", "GlobeBaked"):
            import numpy as np
            if not load or name + "_src" in np.load(os.path.join(out_dir, image_name + "_uv.npz")).files: objs = _merged(objs, name)
        _layout(objs, image_name, out_dir, load=load)
        # The furnishings' night bakes are made at full size and stored at half: baked straight at half size, a bevel
        # or a thin edge narrower than a texel was never drawn, and its texels took the colour of whatever island's
        # margin reached them first (the monitors' code lines: blue and pink along desk legs and frames at night).
        full = name.startswith("DecorBaked")
        for which, suffix, px in (("Day", "", size), ("Night", "_night", size if full else size // 2)):
            use_lights(which); n = image_name + suffix
            sc().cycles.samples = samples * 4 if name in ("TVBaked", "WallsBaked", "TrimBaked") else samples
            imgs.append(_reuse(n, out_dir) if n in reuse else _bake_group(objs, n, out_dir, px, margin=MARGIN, shrink=full and which == "Night"))
            print("BAKED", n, len(objs), "objects", flush=True)
        baked.append((objs, name, imgs, extras))
    use_lights("Day")
    join_hardware()
    for objs, name, imgs, extras in baked: _join(objs, name, imgs[0], extras, imgs[1])
    for ob in [o for o in sc().collection.all_objects if o.name.startswith("cut_")]:
        bpy.data.objects.remove(ob, do_unlink=True)
    for name in ("Ctl_Timer", "Ctl_DialGlass", "Disp_Labels", "Clock_Hour", "Clock_Minute"):
        bpy.data.objects[name].hide_render = False


def _set_origin(ob, p):
    mw = ob.matrix_world.copy()
    ob.data.transform(mw)
    ob.matrix_world = Matrix.Identity(4)
    ob.data.transform(Matrix.Translation(-p))
    ob.location = p


def export_glb(path):
    names = ["RoomBaked", "TrimBaked", "WallsBaked", "ArtBaked", "DecorBakedB", "DecorBakedL", "DecorBakedR", "GlobeBaked", "Clock_Hour", "Clock_Minute", "TVBaked", "TVScreen", "Anchor_" + TV_ID, "Spawn", "SpawnTarget",
             "TVHardware", "Ctl_Knob", "Ctl_Menu", "Ctl_Settings", "Ctl_Timer", "Ctl_Dial", "Ctl_DialGlass", "Disp_Labels"]
    _select([bpy.data.objects[n] for n in names])
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, use_active_scene=True, export_extras=True,
                              export_yup=True, export_apply=True, export_lights=False, export_cameras=False,
                              export_image_format='AUTO', export_materials='EXPORT')
    print("exported", path)


if __name__ == "__main__" and "--all" in sys.argv:
    out = os.path.join(HERE, "out")
    build_room(); bake_all(out); export_glb(os.path.join(out, "room.glb"))
