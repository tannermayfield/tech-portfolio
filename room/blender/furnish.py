"""Everything in the room besides the shell and the TV. exec'd by build_room.py with its globals.

Beach house, present day, with collected vintage pieces. Nothing here is interactive yet:
no object carries an object_id, so the web app cannot pick it.

Zones (Blender metres, the visitor stands at (0, -2) looking +Y):
  back wall   palm tree in the corner | piano | TV with antennas | sideboard, radio, clock above | globe in the corner
  left wall   window | drums, guitar | bed head, pin board; banners on the front wall beside the bed
  right wall  projection screen (projector facing it) | server rack | L-shaped desk round the corner, framed awards
"""
TEX = os.path.join(HERE, "textures", "world.topo.bathy.200408.3x5400x2700.jpg")
ELEV = os.path.join(HERE, "textures", "gebco_08_rev_elev_5400x2700.jpg")
COL = {"cur": "DecorL"}


# ---- helpers --------------------------------------------------------------------------
def M(name, colour, rough=0.5, metal=0.0, coat=0.0, emit=0.0):
    m = bpy.data.materials.get("F_" + name)
    if m: return m
    m = mat_plain("F_" + name, colour, rough, metal=metal, coat=coat)
    if emit:
        b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        b.inputs['Emission Color'].default_value = hexc(colour)
        b.inputs['Emission Strength'].default_value = emit
    return m


def add(name, bm, mat, smooth=False, at=(0, 0, 0), rot=(0, 0, 0), bevel=0.0):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    ob = put(bpy.data.objects.new(name, me), COL["cur"])
    ob.location = at; ob.rotation_euler = rot
    if mat: me.materials.append(mat)
    for p in me.polygons: p.use_smooth = smooth
    if bevel:
        mod = ob.modifiers.new("Bevel", 'BEVEL'); mod.width = bevel; mod.segments = 3; mod.limit_method = 'ANGLE'
    return ob


def B(name, c, size, mat, bevel=0.004, rot=(0, 0, 0)):
    """Box by centre and size."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    return add(name, bm, mat, at=c, rot=rot, bevel=bevel)


def rod(name, p0, p1, r0, mat, r1=None, seg=20):
    p0, p1 = Vector(p0), Vector(p1); d = p1 - p0
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r0, radius2=r0 if r1 is None else r1, depth=d.length)
    ob = add(name, bm, mat, smooth=True, at=(p0 + p1) / 2)
    ob.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    for p in ob.data.polygons:
        if len(p.vertices) > 4: p.use_smooth = False
    return ob


def ball(name, c, r, mat, scale=(1, 1, 1), rot=(0, 0, 0)):
    # built by hand: create_uvsphere orders its faces differently from run to run, which breaks
    # reusing a saved bake layout
    bm = bmesh.new(); U, V = 40, 24
    top, bottom = bm.verts.new((0, 0, r)), bm.verts.new((0, 0, -r))
    g = [[bm.verts.new((r * math.sin(math.pi * j / V) * math.cos(2 * math.pi * i / U), r * math.sin(math.pi * j / V) * math.sin(2 * math.pi * i / U), r * math.cos(math.pi * j / V))) for i in range(U)] for j in range(1, V)]
    for i in range(U):
        k = (i + 1) % U
        bm.faces.new((top, g[0][i], g[0][k])); bm.faces.new((bottom, g[-1][k], g[-1][i]))
        for q, n in zip(g, g[1:]): bm.faces.new((q[i], n[i], n[k], q[k]))
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    return add(name, bm, mat, smooth=True, at=c, rot=rot)


def ring(name, c, R, r, mat, rot=(0, 0, 0), seg=64):
    bm = bmesh.new(); rows = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        rows.append([bm.verts.new(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)))
                     for b in (2 * math.pi * k / 10 for k in range(10))])
    for i in range(seg):
        for k in range(10):
            bm.faces.new((rows[i][k], rows[(i + 1) % seg][k], rows[(i + 1) % seg][(k + 1) % 10], rows[i][(k + 1) % 10]))
    return add(name, bm, mat, smooth=True, at=c, rot=rot)


def lathe(name, c, profile, mat, seg=32):
    bm = bmesh.new()
    rows = [[bm.verts.new((r * math.cos(2 * math.pi * i / seg), r * math.sin(2 * math.pi * i / seg), z)) for i in range(seg)] for r, z in profile]
    for a, b in zip(rows, rows[1:]):
        for i in range(seg): bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    return add(name, bm, mat, smooth=True, at=c)


def plate(name, pts, thick, mat, at, rot, bevel=0.003):
    """A flat outline in local XY, given thickness in Z."""
    bm = bmesh.new(); f = bm.faces.new([bm.verts.new((x, y, -thick / 2)) for x, y in pts])
    ex = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=(0, 0, thick), verts=[v for v in ex['geom'] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add(name, bm, mat, at=at, rot=rot, bevel=bevel)


def words(name, text, size, mat, at, rot, depth=0.002):
    cu = bpy.data.curves.new(name, 'FONT'); cu.body = text; cu.size = size; cu.extrude = depth
    cu.align_x = 'CENTER'; cu.align_y = 'CENTER'
    tmp = bpy.data.objects.new(name + "_c", cu); sc().collection.objects.link(tmp)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp, do_unlink=True)
    ob = put(bpy.data.objects.new(name, me), COL["cur"]); ob.location = at; ob.rotation_euler = rot
    me.materials.clear(); me.materials.append(mat)
    return ob


R90 = math.pi / 2
ART = os.path.join(HERE, "art", "art_atlas.png")
BED_Y = -2.665
FACE_N = (R90, 0, math.pi)          # on the front wall, read from +Y
FACE_S = (R90, 0, 0)                 # text/plates on the back wall, read from -Y
FACE_E = (R90, 0, R90)               # on the left wall, read from +X
FACE_W = (R90, 0, -R90)              # on the right wall, read from -X


def placed(move, build):
    """Build something in its own coordinates, then move all of it."""
    had = set(sc().collection.all_objects)
    build()
    for ob in list(sc().collection.all_objects):
        if ob not in had: ob.matrix_basis = move @ ob.matrix_basis


def spot(x, y, z=0.0, turn=0.0, about=(0, 0)):
    return Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Translation((-about[0], -about[1], 0))


# ---- printed things: cells of blender/art/art_atlas.png (scripts/make-art.mjs) ----------
CERT_CELLS = [((i % 3) * 682, (i // 3) * 520, 682, 520) for i in range(7)]
PHOTO_DESK_LEFT, PHOTO_RADIO, PHOTO_DESK_RIGHT, SHEET_1, SHEET_2 = [(i * 366, 1560, 366, 488) for i in range(5)]


def print_(name, cell, w, h, mat4):
    """A flat print showing one atlas cell; local X right, Y up, Z toward the viewer."""
    m = bpy.data.materials.get("F_Art")
    if not m:
        m, nt, b = new_mat("F_Art")
        uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map = "Map"
        tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = bpy.data.images.load(ART, check_existing=True)
        nt.links.new(uvn.outputs[0], tex.inputs[0]); nt.links.new(tex.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .6
    bm = bmesh.new(); uv = bm.loops.layers.uv.new("Map"); x0, y0, cw, ch = cell
    f = bm.faces.new([bm.verts.new((sx * w / 2, sy * h / 2, 0)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    for loop, (u, v) in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop[uv].uv = ((x0 + 1.5 + u * (cw - 3)) / 2048, 1 - (y0 + ch - 1.5 - v * (ch - 3)) / 2048)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(m)
    ob = put(bpy.data.objects.new(name, me), "Art"); ob.matrix_basis = mat4
    return ob


def frame(name, cell, w, h, mat4, rim=.018, border=.028, depth=.022, colour='#3a2618'):
    """A print in a mat and a moulded frame."""
    wood, card = M("frame" + colour, colour, .35, coat=.4), M("matcard", '#f6f2e8', .9); W, H = w + 2 * border, h + 2 * border
    def at(ob, x=0, y=0, z=0): ob.matrix_basis = mat4 @ Matrix.Translation((x, y, z))
    at(B(name + "Card", (0, 0, 0), (W + .004, H + .004, .004), card, 0), z=.008)
    at(B(name + "Back", (0, 0, 0), (W + rim, H + rim, .006), M("rackdark", '#14171a', .5), 0), z=.003)
    for s in (-1, 1):
        at(B(f"{name}V{s}", (0, 0, 0), (rim, H + 2 * rim, depth), wood, .004), x=s * (W + rim) / 2, z=depth / 2)
        at(B(f"{name}H{s}", (0, 0, 0), (W + 2 * rim - .002, rim, depth - .0006), wood, .004), y=s * (H + rim) / 2, z=depth / 2)
    print_(name + "Print", cell, w, h, mat4 @ Matrix.Translation((0, 0, .0108)))


def table_frame(name, cell, w, h, x, y, top, facing, **kw):
    """A frame standing on a surface, leaning back on an easel leg. facing: degrees, 0 = +X."""
    H = h + 2 * kw.get("border", .012) + 2 * kw.get("rim", .016); lean = .20
    base = Matrix.Translation((x, y, top)) @ Matrix.Rotation(math.radians(facing + 90), 4, 'Z')
    m = base @ Matrix.Translation((0, 0, H / 2 * math.cos(lean) + .006)) @ Matrix.Rotation(R90 - lean, 4, 'X')
    frame(name, cell, w, h, m, **{"rim": .016, "border": .012, "depth": .016, **kw})
    leg = rod(name + "Leg", base @ Vector((0, .010, H * .62)), base @ Vector((0, .105, .002)), .006, M("rackdark", '#14171a', .5), seg=10)


# ---- back wall --------------------------------------------------------------------------
def clock():
    """The room clock above the radio table. Face and case are baked; the hands are separate nodes."""
    c = Vector((1.55, ROOM_Y[1] - 0.03, 1.94)); wood, cream, ink = M("teak", '#7a4a2a', .4), M("clockface", '#f3ead6', .6), M("ink", '#1d1a17', .5)
    rod("ClockCase", c + Vector((0, .03, 0)), c + Vector((0, -.03, 0)), .25, wood, seg=72)
    rod("ClockFace", c + Vector((0, -.028, 0)), c + Vector((0, -.033, 0)), .222, cream, seg=72)
    for i in range(60):
        a = 2 * math.pi * i / 60; big = i % 5 == 0; r0, r1 = (.182 if big else .2), .212
        d = Vector((math.sin(a), 0, math.cos(a)))
        rod(f"ClockTick{i}", c + d * r0 + Vector((0, -.0345, 0)), c + d * r1 + Vector((0, -.0345, 0)), .004 if big else .0016, ink, seg=6)
    for i in range(1, 13):
        a = 2 * math.pi * i / 12
        words(f"ClockNum{i}", str(i), .045, ink, c + Vector((math.sin(a) * .155, -.035, math.cos(a) * .155)), FACE_S, .0008)
    for name, length, width, y, kind in (("Clock_Hour", .115, .013, -.041, "hour"), ("Clock_Minute", .175, .009, -.046, "minute")):
        ob = plate(name, [(-width, -.03), (width, -.03), (width * .45, length), (-width * .45, length)], .003, ink, (0, 0, 0), (0, 0, 0), 0)
        ob.data.transform(Matrix.Rotation(R90, 4, 'X'))                 # points up (+Z), faces -Y
        ob.location = c + Vector((0, y, 0)); ob["clock"] = kind
        for k in list(ob.users_collection): k.objects.unlink(ob)
        put(ob, "Export")
    rod("ClockPin", c + Vector((0, -.033, 0)), c + Vector((0, -.052, 0)), .012, M("brass", '#b9975a', .3, 1.0), seg=24)


def banners():
    """Team colours and names in plain type, on the wall beside the bed. No logos. Read from the room: Braves, Cougars, Jazz."""
    y = ROOM_Y[0] + 0.02
    for x, name, sub, base, band, text in ((-1.95, "BRAVES", "ATLANTA", '#13274f', '#b5182f', '#f4efe4'),
                                           (-2.50, "COUGARS", "BYU", '#0a2a5e', '#e9edf2', '#f4efe4'),
                                           (-3.05, "JAZZ", "UTAH", '#2b1a55', '#e8a21c', '#f4efe4')):
        w, h, z = .44, .88, 1.80
        pts = [(-w / 2, h / 2), (-w / 2, -h / 2 + .10), (0, -h / 2), (w / 2, -h / 2 + .10), (w / 2, h / 2)]
        plate("Banner" + name, pts, .008, M("felt" + name, base, .95), (x, y, z), FACE_N, .002)
        B("BannerBand" + name, (x, y + .007, z + .25), (w, .006, .055), M("band" + name, band, .95), 0)
        B("BannerBand2" + name, (x, y + .007, z - .155), (w, .006, .022), M("band" + name, band, .95), 0)
        words("BannerSub" + name, sub, .055, M("btext", text, .9), (x, y + .009, z + .14), FACE_N)
        words("BannerTxt" + name, name, .093 if len(name) < 7 else .074, M("btext", text, .9), (x, y + .009, z + .03), FACE_N)
        rod("BannerRod" + name, (x - w / 2 - .03, y + .01, z + h / 2), (x + w / 2 + .03, y + .01, z + h / 2), .010, M("teak", '#7a4a2a', .4))


def sideboard():
    walnut, brass, x, y, w = M("walnut", '#6a4128', .38), M("brass", '#b9975a', .3, 1.0), 1.55, ROOM_Y[1] - .25, 1.10
    B("Sideboard", (x, y, .46), (w, .40, .46), walnut, .012)
    for k in (-1, 1):
        B(f"SideDoor{k}", (x + k * w * .243, y - .204, .46), (w * .47, .016, .40), M("walnut2", '#7d5033', .4), .006)
        rod(f"SideKnob{k}", (x + k * .05, y - .212, .46), (x + k * .05, y - .235, .46), .013, brass)
    for sx in (-1, 1):
        for sy in (-1, 1): rod(f"SideLeg{sx}{sy}", (x + sx * .45, y + sy * .14, .24), (x + sx * .51, y + sy * .165, 0), .022, walnut, .012)
    top = .69
    # vintage tabletop radio
    rx = x - .28
    B("RadioBody", (rx, y, top + .15), (.44, .22, .30), M("walnut", '#6a4128', .38), .05)
    B("RadioFace", (rx - .08, y - .109, top + .15), (.22, .012, .22), M("grille", '#c9b48a', .95), .01)
    for k in range(7): rod(f"RadioSlat{k}", (rx - .18, y - .118, top + .07 + k * .027), (rx + .02, y - .118, top + .07 + k * .027), .0035, M("walnut2", '#7d5033', .4), seg=8)
    rod("RadioDial", (rx + .125, y - .108, top + .2), (rx + .125, y - .120, top + .2), .055, M("clockface", '#f3ead6', .6), seg=40)
    ring("RadioDialRing", (rx + .125, y - .120, top + .2), .055, .006, brass, (R90, 0, 0))
    for k in (-1, 1): rod(f"RadioKnob{k}", (rx + .125 + k * .04, y - .108, top + .085), (rx + .125 + k * .04, y - .135, top + .085), .018, M("bakelite", '#33241a', .3), seg=24)
    # a small vase and a family photograph
    vx = x + .09
    lathe("Vase", (vx, y + .03, top), [(.0, 0), (.05, 0), (.072, .07), (.052, .15), (.028, .19), (.036, .22)], M("seaglass", '#8fb9b1', .25, coat=.5))
    for i in range(9):
        a = i * 2.4; rod(f"Reed{i}", (vx, y + .03, top + .18), (vx + .07 * math.cos(a), y + .03 + .05 * math.sin(a), top + .40 + .04 * (i % 3)), .003, M("reed", '#c8ad78', .9), seg=6)
    table_frame("RadioPhoto", PHOTO_RADIO, .177, .236, x + .33, y - .04, top, -100, colour='#8a5a34')


def rack():
    """Server rack: data pipelines on top, application databases below, each title above its drawers."""
    x, y, w, d, h = 3.27, -.84, .62, .62, 1.96; steel, dark = M("racksteel", '#23282d', .45, .6), M("rackdark", '#14171a', .5)
    def build():
        B("RackBack", (x, y + d / 2 - .016, h / 2), (w - .062, .03, h - .124), dark)
        for s in (-1, 1): B(f"RackSide{s}", (x + s * (w / 2 - .015), y, h / 2), (.03, d, h - .122), steel, .003)
        for z in (.03, h - .03): B(f"RackCap{z}", (x, y, z), (w, d, .06), steel, .008)
        front = y - d / 2
        def unit(i, z, hh, tint):
            B(f"RackUnit{i}", (x, y - .02, z), (w - .07, d - .05, hh - .012), M("unit" + tint, tint, .4, .5), .005)
            for s in (-1, 1): rod(f"RackHandle{i}{s}", (x + s * .23, front - .022, z - hh * .25), (x + s * .23, front - .022, z + hh * .25), .006, M("alu", '#aeb4b9', .3, 1.0), seg=10)
            for k in range(9): B(f"RackVent{i}{k}", (x - .10 + k * .022, front + .003, z), (.009, .006, hh * .42), dark, 0)
            for k, c in enumerate(('#38d39f', '#38d39f', '#f2b84b')):
                rod(f"RackLed{i}{k}", (x + .13 + k * .022, front + .004, z), (x + .13 + k * .022, front - .004, z), .005, M("led" + c, c, .4, emit=6.0), seg=10)
        def title(tag, text, z):
            B("RackLabel" + tag, (x, front + .004, z), (w - .07, .012, .06), M("brassplate", '#b9975a', .35, .9), .003)
            words(f"RackLabel{tag}T", text, .032, M("ink", '#1d1a17', .5), (x, front - .004, z), FACE_S, .0008)
        title("Top", "DATA PIPELINES", 1.855)
        for i in range(4): unit(i, 1.745 - i * .145, .14, '#2f4a57')
        title("Low", "PROJECT DATABASES", 1.195)
        for i in range(6): unit(10 + i, 1.09 - i * .135, .13, '#3b3f45')
        B("RackBase", (x, y - .02, .205), (w - .07, d - .05, .27), dark, .005)
    placed(spot(x, y, 0, -R90, (x, y)), build)


# ---- left wall --------------------------------------------------------------------------
def guitar():
    x, y = -3.28, -.44; top, side, dark = M("spruce", '#d7a866', .3, coat=.6), M("mahog", '#6a3420', .35, coat=.5), M("ebony", '#241a15', .45)
    chrome, bone = M("chrome", '#d9dcdd', .15, 1.0), M("bone", '#efe6d0', .5)
    def build():
        pts = []
        for i in range(72):
            a = 2 * math.pi * i / 72; v = math.sin(a)
            w = .185 - .035 * v - .050 * math.exp(-((v - .18) / .28) ** 2)
            pts.append((w * math.cos(a), .245 * v))
        at, rot = Vector((x, y, .47)), (R90 - .16, 0, R90)
        q = (Matrix.Rotation(R90, 3, 'Z') @ Matrix.Rotation(R90 - .16, 3, 'X'))
        at3 = lambda X, Y, Z: at + q @ Vector((X, Y, Z))
        plate("GuitarBody", pts, .10, side, at, rot, .008); plate("GuitarTop", pts, .006, top, at3(0, 0, .052), rot, .002)
        rod("GuitarHole", at3(0, .07, .053), at3(0, .07, .0565), .050, dark, seg=40)
        ring("GuitarRosette", at3(0, .07, .0565), .055, .004, M("walnut2", '#7d5033', .4), rot)
        B("GuitarBridge", at3(0, -.11, .060), (.13, .024, .012), dark, .003, rot); B("GuitarSaddle", at3(0, -.106, .0675), (.060, .004, .006), bone, 0, rot)
        B("GuitarNeck", at3(0, .41, .050), (.052, .40, .026), M("mahog", '#6a3420', .35), .006, rot)
        B("GuitarBoard", at3(0, .365, .066), (.050, .49, .008), dark, .002, rot); B("GuitarNut", at3(0, .612, .067), (.050, .006, .014), bone, .001, rot)
        for k in range(12): f_ = .612 - .49 * (1 - 2 ** (-(k + 1) / 12)) * 1.46; B(f"GuitarFret{k}", at3(0, f_, .0706), (.048, .0022, .0022), chrome, 0, rot)
        plate("GuitarHead", [(-.026, -.085), (.026, -.085), (.040, -.055), (.040, .085), (.016, .096), (0, .088), (-.016, .096), (-.040, .085), (-.040, -.055)], .020, M("mahog", '#6a3420', .35), at3(0, .700, .047), rot, .004)
        for k in range(6):                                   # low E, A, D up the left side; high E, B, G up the right
            s, row = (-1, k) if k < 3 else (1, 5 - k); X, P = -.019 + k * .0076, (s * .024, .650 + row * .046)
            rod(f"GuitarString{k}", at3(X, -.106, .0708), at3(X, .612, .0746), .0011 + .0003 * (k < 3), chrome, seg=6)
            rod(f"GuitarHeadString{k}", at3(X, .612, .0746), at3(P[0], P[1], .0640), .0011 + .0003 * (k < 3), chrome, seg=6)
            rod(f"GuitarPost{k}", at3(*P, .056), at3(*P, .0675), .0048, chrome, seg=14); ring(f"GuitarWind{k}", at3(*P, .0640), .0052, .0013, chrome, rot, 20)
            rod(f"GuitarShaft{k}", at3(s * .036, P[1], .047), at3(s * .054, P[1], .047), .0032, chrome, seg=10); B(f"GuitarPeg{k}", at3(s * .060, P[1], .047), (.014, .020, .008), bone, .003, rot)
        for s in (-1, 1): rod(f"GStand{s}", (x - .10, y, .52), (x + .18, y + s * .18, 0), .012, M("racksteel", '#23282d', .45, .6))
        rod("GStandBack", (x - .10, y, .52), (x - .22, y, 0), .012, M("racksteel", '#23282d', .45, .6))
        rod("GStandRest", (x + .05, y - .14, .24), (x + .05, y + .14, .24), .014, dark)
    placed(spot(-3.14, -1.42, 0, math.radians(52), (x, y)), build)      # turned toward the TV


def piano():
    x, y, w = -3.60 + .31, -1.55, 1.46; black, ivory, wood = M("pianoblack", '#17120f', .18, coat=.8), M("ivory", '#f4efe2', .35), M("piano", '#4a2b1b', .24, coat=.7)
    brass = M("brass", '#b9975a', .3, 1.0)
    def build():
        B("PianoBody", (x - .06, y, .60), (.44, w, 1.20), wood, .012)
        B("PianoLid", (x - .04, y, 1.215), (.50, w + .04, .03), wood, .008)
        B("PianoKeybed", (x + .26, y, .67), (.30, w, .07), wood, .008)
        for s in (-1, 1):
            B(f"PianoCheek{s}", (x + .26, y + s * (w / 2 - .035), .735), (.30, .07, .10), wood, .012)
            rod(f"PianoLeg{s}", (x + .36, y + s * (w / 2 - .08), .64), (x + .36, y + s * (w / 2 - .08), 0), .036, wood, .026)
            B(f"PianoToe{s}", (x + .12, y + s * (w / 2 - .04), .06), (.52, .08, .12), wood, .01)
        B("PianoFelt", (x + .155, y, .75), (.012, w - .16, .09), M("felt", '#6b1f24', .95), 0)
        n, kw = 52, (w - .16) / 52
        for i in range(n):
            yy = y - (w - .16) / 2 + (i + .5) * kw
            B(f"Key{i}", (x + .282, yy, .716), (.225, kw - .0012, .022), ivory, .0015)
            if i < n - 1 and i % 7 in (0, 2, 3, 5, 6): B(f"KeyB{i}", (x + .232, yy + kw / 2, .732), (.135, kw * .55, .022), black, .002)
        # music desk: a tilted board, a ledge with a lip, and two pages standing on it
        tilt = Matrix.Rotation(-.14, 4, 'Y')
        B("PianoMusic", (x + .175, y, 1.035), (.02, .64, .29), wood, .006, (0, -.14, 0))
        B("PianoLedge", (x + .214, y, .888), (.072, .66, .016), wood, .004); B("PianoLip", (x + .246, y, .902), (.010, .66, .024), wood, .003)
        for s, cell in ((-1, SHEET_1), (1, SHEET_2)):
            c = Vector((x + .1905, y + s * .104, 1.0305))
            B(f"Sheet{s}", c, (.0022, .200, .267), M("paper", '#f6f1e4', .9), 0, (0, -.14, 0))
            print_(f"SheetPrint{s}", cell, .199, .2655, Matrix.Translation(c) @ tilt @ Matrix.Translation((.0016, 0, 0)) @ Matrix.Rotation(R90, 4, 'Z') @ Matrix.Rotation(R90, 4, 'X'))
        # the three pedals
        B("PedalBoard", (x + .168, y, .075), (.022, .36, .11), wood, .006)
        for k in (-1, 0, 1):
            B(f"PedalSlot{k}", (x + .1795, y + k * .085, .062), (.003, .040, .042), black, 0)
            rod(f"PedalArm{k}", (x + .17, y + k * .085, .060), (x + .245, y + k * .085, .050), .009, brass, seg=16)
            B(f"Pedal{k}", (x + .272, y + k * .085, .046), (.085, .046, .012), brass, .006, (0, .10, 0)); rod(f"PedalTip{k}", (x + .312, y + k * .085, .036), (x + .312, y + k * .085, .048), .023, brass, seg=28)
        bx = x + .82
        B("BenchTop", (bx, y, .50), (.36, .74, .07), M("leather", '#5b3622', .5), .018)
        for sx in (-1, 1):
            for sy in (-1, 1): rod(f"BenchLeg{sx}{sy}", (bx + sx * .14, y + sy * .31, .47), (bx + sx * .15, y + sy * .33, 0), .022, wood, .016)
    placed(spot(-1.72, ROOM_Y[1] - .31, 0, -R90, (x, y)), build)         # against the back wall, left of the TV


def pinboard():
    x, y, z, k = -3.60, BED_Y, 1.83, 1.22; frame_ = M("teak", '#7a4a2a', .4)
    B("PinFrame", (x + .018, y, z), (.036, 1.24 * k, .82 * k), frame_, .008); B("PinCork", (x + .034, y, z), (.012, 1.24 * k - .08, .82 * k - .08), M("cork", '#c69a66', .98), 0)
    notes = ((-.40, .18, '#f5d76e', .06), (-.18, .20, '#8fd0c7', -.05), (.06, .16, '#f2a38c', .04), (.32, .20, '#f5d76e', -.07), (-.36, -.08, '#f2a38c', -.04),
             (-.10, -.10, '#f7f2e6', .05), (.14, -.07, '#8fd0c7', .03), (.40, -.10, '#f7f2e6', -.05), (-.24, -.27, '#8fd0c7', .07), (.26, -.28, '#f5d76e', .02))
    for i, (dy, dz, c, a) in enumerate(notes):
        B(f"Note{i}", (x + .043, y + dy * k, z + dz * k), (.003, .15, .15), M("note" + c, c, .9), 0, (a, 0, 0))
        ball(f"Pin{i}", (x + .050, y + dy * k, z + dz * k + .058), .010, M("pin%d" % (i % 3), ('#b5182f', '#13274f', '#e8a21c')[i % 3], .3))


# ---- right wall -------------------------------------------------------------------------
def screen():
    x, y, w, h, z = 3.57, .86, 1.70, .96, 1.64
    rod("ScreenCase", (x - .03, y - w / 2 - .07, z + h / 2 + .10), (x - .03, y + w / 2 + .07, z + h / 2 + .10), .045, M("whitemetal", '#eceae4', .4), seg=28)
    B("ScreenBlack", (x, y, z), (.006, w, h + .16), M("screenblack", '#15171a', .9), 0)
    B("ScreenWhite", (x - .005, y, z), (.006, w - .08, h), M("screenwhite", '#f2f1ec', .85), 0)
    rod("ScreenBar", (x - .004, y - w / 2 - .02, z - h / 2 - .09), (x - .004, y + w / 2 + .02, z - h / 2 - .09), .015, M("screenblack", '#15171a', .9))


def projector():
    """Tape projector on a rolling cart in front of the radio table, facing the screen."""
    x, y, steel, dark, brass = 1.72, .86, M("projgrey", '#8d8f86', .4, .4), M("rackdark", '#14171a', .5), M("brass", '#b9975a', .3, 1.0)
    for z in (.18, .72): B(f"Cart{z}", (x, y, z), (.58, .44, .028), M("walnut", '#6a4128', .38), .006)
    for sx in (-1, 1):
        for sy in (-1, 1):
            rod(f"CartLeg{sx}{sy}", (x + sx * .26, y + sy * .19, .74), (x + sx * .26, y + sy * .19, .07), .012, M("racksteel", '#23282d', .45, .6))
            rod(f"CartWheel{sx}{sy}", (x + sx * .26, y + sy * .19 - .012, .035), (x + sx * .26, y + sy * .19 + .012, .035), .035, dark, seg=24)
    B("ProjBody", (x - .02, y, .85), (.42, .26, .22), steel, .03)
    B("ProjBand", (x - .02, y, .80), (.425, .265, .03), M("teal", '#1f6f78', .4), .004)
    rod("ProjLens", (x + .18, y, .87), (x + .33, y, .89), .052, dark, seg=36); rod("ProjGlass", (x + .325, y, .889), (x + .333, y, .890), .042, M("lensglass", '#9fd3e6', .08, coat=1.0, emit=.6), seg=36)
    B("ProjSlot", (x - .06, y - .131, .88), (.22, .010, .050), dark, .004); B("ProjTape", (x - .06, y - .150, .88), (.19, .05, .030), M("bakelite", '#33241a', .3), .004)
    for k in (-1, 1):
        c = Vector((x - .04 + k * .12, y + .02, 1.09)); ring(f"Reel{k}", c, .105, .010, brass, (R90, 0, 0), 48)
        rod(f"ReelHub{k}", c + Vector((0, -.014, 0)), c + Vector((0, .014, 0)), .026, dark, seg=24)
        for j in range(5): a = 2 * math.pi * j / 5; rod(f"ReelSpoke{k}{j}", c, c + Vector((math.cos(a) * .10, 0, math.sin(a) * .10)), .006, brass, seg=8)


def certificates():
    """Seven framed awards on the right wall, above the desk."""
    row = ((0, 1, 2), (3, 4, 5, 6))
    for r, (cells, z) in enumerate(zip(row, (2.15, 1.69))):
        for i, c in enumerate(cells):
            y = -2.27 - (i - (len(cells) - 1) / 2) * .535
            frame(f"Cert{c}", CERT_CELLS[c], .436, .3325, Matrix.Translation((ROOM_X[1] - .001, y, z)) @ Matrix.Rotation(-R90, 4, 'Z') @ Matrix.Rotation(R90, 4, 'X'), border=.014)


def desk():
    """A present-day L-shaped desk that sweeps round the corner, with BravOS on two monitors."""
    top, th = .74, .036; ash, matte, alu, black, white = M("deskash", '#c8ad88', .42), M("deskblack", '#17191c', .45, .5), M("alu2", '#c9cdd0', .3, .9), M("glassblack", '#0c0e11', .12, coat=1.0), M("towerwhite", '#e9ebec', .4)
    brass, R, ix, iy = M("brass", '#b9975a', .3, 1.0), .80, 2.90, -2.70
    arc = [(ix - R + R * math.cos(a), iy + R - R * math.sin(a)) for a in (R90 * (1 - i / 28) for i in range(29))]
    pts = [(3.585, -1.36), (2.96, -1.36), (2.918, -1.378), (2.90, -1.42)] + list(reversed(arc)) + [(1.76, iy), (1.718, iy - .018), (1.70, iy - .06), (1.70, -3.385), (3.585, -3.385)]
    plate("DeskTop", list(reversed(pts)), th, ash, (0, 0, top), (0, 0, 0), .003)
    for tag, c, sx, sy in (("A", (3.25, -1.50), .56, .05), ("B", (1.84, -3.06), .05, .54)):       # sled legs at the two ends
        B(f"DeskFoot{tag}", (*c, .02), (sx, sy, .04), matte, .006); B(f"DeskRail{tag}", (*c, top - .04), (sx, sy, .035), matte, .006)
        for s in (-1, 1): B(f"DeskPost{tag}{s}", (c[0] + s * (sx / 2 - .025) * (sx > sy), c[1] + s * (sy / 2 - .025) * (sy > sx), top / 2 - .01), (.05, .05, top - .05), matte, .006)
    rod("DeskCornerPost", (3.40, -3.20, 0), (3.40, -3.20, top - .02), .035, matte)
    B("DeskPedestal", (3.31, -1.92, .33), (.46, .46, .58), white, .012)
    for k in range(3): B(f"PedestalFront{k}", (3.076, -1.92, .515 - k * .185), (.012, .43, .172), M("pedfront", '#f3f4f4', .45), .004); B(f"PedestalPull{k}", (3.066, -1.92, .585 - k * .185), (.012, .16, .012), brass, .003)
    c, n, t = Vector((3.03, -2.83, 0)), Vector((-1, 1, 0)).normalized(), Vector((1, 1, 0)).normalized()
    def monitor(tag, screen_):
        B(f"Mon{tag}Panel", (0, .012, 0), (.640, .022, .372), matte, .008); B(f"Mon{tag}Glass", (0, -.0015, 0), (.630, .004, .362), black, .001)
        screen_(tag)
        rod(f"Mon{tag}Arm", (0, .10, -.03), (0, .02, 0), .020, alu); rod(f"Mon{tag}Post", (0, .10, -.28), (0, .10, .02), .018, alu); rod(f"Mon{tag}Foot", (0, .07, -.302), (0, .07, -.288), .105, alu, seg=44)
    def wallpaper(tag):
        B(f"Mon{tag}Glow", (0, -.0042, 0), (.618, .002, .350), M("monitor", '#1a4d7a', .3, emit=.9), 0)
        for k in range(3):
            hill = [(-.309 + .618 * i / 40, -.175 + .030 + (2 - k) * .030 + .016 * math.sin(i * .16 + k * 2.1) + .008 * math.sin(i * .37 + k)) for i in range(41)]
            plate(f"Mon{tag}Wave{k}", [(-.309, -.175)] + [(.309, -.175)] + hill[::-1], .0006, M(f"monwave{k}", ('#205f8c', '#1f7496', '#2f93a8')[k], .4, emit=.8), (0, -.0056 - k * .0007, 0), FACE_S, 0)
        words(f"Mon{tag}Text", "BravOS", .085, M("montext", '#e8f2fb', .5, emit=2.0), (0, -.0080, .035), FACE_S, .0004)
    def code(tag):
        B(f"Mon{tag}Glow", (0, -.0042, 0), (.618, .002, .350), M("mondark", '#141c26', .3, emit=.5), 0)
        B(f"Mon{tag}Side", (-.262, -.0056, 0), (.094, .001, .350), M("monside", '#1d2936', .4, emit=.5), 0)
        inks = ('#6fb7e9', '#e5b567', '#9ccf8e', '#d58bb0', '#b9c4d0')
        for k in range(17):
            xx = -.195 + (k * 7 % 4) * .022
            for j in range(1 + (k * 5 % 4)):
                ww = .030 + ((k * 13 + j * 29) % 7) * .013
                if xx + ww > .295: break
                B(f"Mon{tag}Line{k}{j}", (xx + ww / 2, -.0058, .148 - k * .0185), (ww, .0008, .0075), M("monink" + inks[(k + j * 3) % 5], inks[(k + j * 3) % 5], .5, emit=1.0), 0); xx += ww + .012
        for k in range(9): B(f"Mon{tag}File{k}", (-.268 + (k % 3 > 0) * .006, -.0062, .145 - k * .024), (.055 + (k * 3 % 4) * .004, .0006, .007), M("monfile", '#8fa3b5', .5, emit=.8), 0)
    for tag, s, show in (("L", 1, wallpaper), ("R", -1, code)):
        p = c + t * s * .333
        placed(spot(p.x, p.y, top + .325, math.radians(135 + s * 9 + 90)), lambda: monitor(tag, show))
    for ob in sc().collection.all_objects:
        if ob.name.startswith("Mon") and any(k in ob.name for k in ("Glow", "Text", "Glass", "Line", "Wave", "File", "Side")): ob.visible_glossy = False       # no mirrored screens in the piano
    k0 = c + n * .345
    def keys():
        B("DeskPad", (0, 0, .0015), (.86, .32, .003), M("leather2", '#39454c', .7), .001)
        B("Keyboard", (-.06, 0, .011), (.40, .125, .014), alu, .005)
        for r in range(5):
            for j in range(14): B(f"Cap{r}{j}", (-.06 - .183 + j * .0282, .046 - r * .023, .0205), (.0245, .0195, .006), M("keycaps", '#f0f1f2', .6), .0015)
        B("Mouse", (.25, 0, .017), (.058, .105, .026), M("keycaps", '#f0f1f2', .6), .012)
    placed(spot(k0.x, k0.y, top + th / 2, math.radians(135 + 90)), keys)
    lathe("Mug", (3.28, -2.24, top + th / 2), [(0, 0), (.038, 0), (.040, .09), (.036, .09), (.034, .008), (0, .008)], M("mug", '#e07a4b', .4))
    B("Tower", (2.20, -3.16, .25), (.20, .42, .44), white, .014); B("TowerGlass", (2.303, -3.16, .25), (.004, .36, .38), black, .001)
    # left of the left monitor: a photograph. At the right end: a lamp and another, both facing the chair
    table_frame("DeskPhotoL", PHOTO_DESK_LEFT, .192, .256, 3.26, -1.60, top + th / 2, 191, colour='#17191c')
    table_frame("DeskPhotoR", PHOTO_DESK_RIGHT, .165, .220, 2.26, -3.13, top + th / 2, 88, colour='#8a5a34')
    lx, ly, lz = 1.90, -3.18, top + th / 2
    rod("LampBase", (lx, ly, lz), (lx, ly, lz + .022), .080, M("marble", '#ece8e0', .25, coat=.5), seg=48); rod("LampStem", (lx, ly, lz + .02), (lx, ly, lz + .34), .0085, brass); ball("LampKnob", (lx, ly, lz + .045), .020, brass)
    lathe("LampShade", (lx, ly, lz + .27), [(.125, 0), (.092, .165), (.090, .165), (.122, 0)], M("lampshade", '#f1e6cf', .9), 56); ball("LampBulb", (lx, ly, lz + .33), .032, M("bulb", '#ffe6bd', .4, emit=1.2)); rod("LampFinial", (lx, ly, lz + .34), (lx, ly, lz + .46), .004, brass, seg=10); ball("LampTop", (lx, ly, lz + .462), .010, brass)
    def chair():
        fabric = M("chairfabric", '#34505a', .85)
        B("ChairSeat", (0, 0, .48), (.50, .50, .075), fabric, .034); B("ChairBack", (-.255, 0, .80), (.050, .46, .52), fabric, .024, (0, -.14, 0)); B("ChairSpine", (-.285, 0, .62), (.026, .06, .34), matte, .008, (0, -.14, 0)); B("ChairLink", (-.16, 0, .435), (.26, .06, .022), matte, .006)
        for s in (-1, 1): B(f"ChairArm{s}", (-.02, s * .275, .665), (.25, .055, .026), matte, .010); rod(f"ChairArmPost{s}", (-.04, s * .275, .66), (-.04, s * .245, .45), .012, matte)
        rod("ChairPost", (0, 0, .44), (0, 0, .10), .026, M("chrome", '#d9dcdd', .15, 1.0))
        for k in range(5):
            a = 2 * math.pi * k / 5 + .3; e = Vector((math.cos(a) * .28, math.sin(a) * .28, .06)); rod(f"ChairSpoke{k}", (0, 0, .10), e, .017, matte); ball(f"ChairWheel{k}", e - Vector((0, 0, .03)), .030, black)
    placed(spot(2.40, -2.20, 0, math.radians(-45)), chair)


# ---- globe, palm, surfboard, drums ----------------------------------------------------
def globe_map():
    """Paint the globe from NASA's Blue Marble and elevation maps: tinted by height like a
    school relief globe, with a graticule. Returns (image path, height array, north up)."""
    import numpy as np
    def load(path, w=2048, h=1024):
        im = bpy.data.images.load(path, check_existing=False); im.scale(w, h)
        a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[..., :3]; bpy.data.images.remove(im); return a
    blue, elev = load(TEX), load(ELEV)[..., 0]
    sea = (blue[..., 2] > blue[..., 0] * 1.45) & (blue.mean(-1) < .42) & (elev < .03)
    land = ~sea
    rgb = lambda s: np.array([int(s[i:i + 2], 16) / 255 for i in (1, 3, 5)], dtype=np.float32)
    stops = [(0, rgb('#93a974')), (.10, rgb('#b9b777')), (.24, rgb('#d8bd80')), (.45, rgb('#b98552')), (.70, rgb('#8c5c3c')), (1, rgb('#f2ece2'))]
    tint = np.stack([np.interp(elev, [s[0] for s in stops], [s[1][k] for s in stops]) for k in range(3)], -1)
    ice = (blue.mean(-1) > .72)[..., None]
    col_ = np.where(land[..., None], np.where(ice, rgb('#eef0ee'), tint * .72 + np.clip(blue * 1.35, 0, 1) * .28), 0)
    depth = np.clip((blue.mean(-1) - .04) / .22, 0, 1)[..., None]
    col_ = np.where(land[..., None], col_, rgb('#4f7f92') * (1 - depth) + rgb('#86b3b5') * depth)
    edge = land ^ np.roll(land, 1, 1) | land ^ np.roll(land, 1, 0)
    col_[edge] *= .62
    h, w = elev.shape
    for k in range(24): col_[:, int(k * w / 24) % w] *= .84
    for k in range(1, 12): col_[int(k * h / 12)] *= .84 if k != 6 else .66
    out = np.ones((h, w, 4), dtype=np.float32); out[..., :3] = np.clip(col_, 0, 1)
    path = os.path.join(HERE, "out", "globe_map.png"); os.makedirs(os.path.dirname(path), exist_ok=True)
    im = bpy.data.images.new("globe_map", w, h); im.pixels.foreach_set(out.ravel()); im.filepath_raw = path; im.file_format = 'PNG'; im.save()
    k = np.ones(3, dtype=np.float32) / 3                                        # take the 8-bit steps off the heights
    e = elev
    for axis in (0, 1): e = np.apply_along_axis(lambda v: np.convolve(v, k, 'same'), axis, e)
    lat = np.abs(np.linspace(-90, 90, h))[:, None]                              # flat toward the poles, where the map is all edges
    polar = np.clip((74 - lat) / 14, 0, 1)
    return path, np.where(land, .0020 + .0260 * np.power(np.clip(e, 0, 1), .85), 0) * polar


def globe():
    """PolyBot's big floor globe: raised relief, matt finish, in a four-legged walnut stand."""
    c, r = Vector((3.07, 1.75, .78)), .345
    path, height = globe_map(); H, W = height.shape
    m, nt, b = new_mat("F_GlobeMap")
    uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map = "Map"
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = bpy.data.images.load(path, check_existing=False)
    nt.links.new(uvn.outputs[0], tex.inputs[0]); nt.links.new(tex.outputs[0], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = .88
    ht = nt.nodes.new('ShaderNodeTexImage'); ht.image = bpy.data.images.load(ELEV, check_existing=True); ht.image.colorspace_settings.name = 'Non-Color'
    bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .55; bp.inputs['Distance'].default_value = .012      # the fine ridges between vertices
    nt.links.new(uvn.outputs[0], ht.inputs[0]); nt.links.new(ht.outputs[0], bp.inputs['Height']); nt.links.new(bp.outputs[0], b.inputs['Normal'])
    spec = b.inputs.get('Specular IOR Level')
    if spec: spec.default_value = .12                                           # paper and paint, not glass
    bm = bmesh.new(); uv = bm.loops.layers.uv.new("Map"); U, V = 288, 144
    def at(j, i):
        row = min(H - 1, max(0, int((1 - j / V) * H))); up = height[row, int(i / U * W) % W] if 0 < j < V else 0
        rr, th, ph = r + float(up), math.pi * j / V, 2 * math.pi * i / U
        return (rr * math.sin(th) * math.cos(ph), rr * math.sin(th) * math.sin(ph), rr * math.cos(th))
    g = [[bm.verts.new(at(j, i)) for i in range(U + 1)] for j in range(V + 1)]
    for j in range(V):
        for i in range(U):
            q = ((j, i), (j + 1, i), (j + 1, i + 1), (j, i + 1))
            f = bm.faces.new([g[a][k] for a, k in q])
            for loop, (a, k) in zip(f.loops, q): loop[uv].uv = (k / U, 1 - a / V)
    ob = add("GlobeBall", bm, m, smooth=True, at=c)
    ob.rotation_euler = (math.radians(12), 0, math.radians(-190))               # Americas toward the visitor
    walnut, brass = M("walnut", '#6a4128', .38), M("brass", '#b9975a', .3, 1.0)
    ring("GlobeMeridian", c, r + .034, .010, brass, (R90, 0, math.radians(20)))
    ring("GlobeHorizon", c, r + .068, .030, walnut); ring("GlobeHorizonInlay", c + Vector((0, 0, .029)), r + .068, .006, brass)
    for k in range(4):
        a = math.pi / 4 + k * R90; d = Vector((math.cos(a), math.sin(a), 0))
        rod(f"GlobeLeg{k}", c + d * (r + .068) - Vector((0, 0, .01)), Vector((c.x, c.y, 0)) + d * (r + .02), .030, walnut, .018)
        rod(f"GlobeBrace{k}", (c.x, c.y, .20), Vector((c.x, c.y, .20)) + d * (r + .02), .014, walnut)
    ball("GlobeFinial", (c.x, c.y, .20), .04, brass)


def palm_tree():
    """An indoor palm between the windows, kept clear of both walls and the ceiling."""
    x, y = -2.98, 1.70
    lathe("PalmPot", (x, y, 0), [(0, 0), (.155, 0), (.215, .36), (.20, .385), (.185, .36), (0, .35)], M("basketA", '#b98f5c', .95), 48)
    bark, leaf = M("bark", '#8a6b4a', .95), M("palm", '#3f7a49', .6)
    pts = [Vector((x + .05 * math.sin(i / 14 * 2.4), y - .10 * (i / 14) ** 1.6, .34 + 1.70 * i / 14)) for i in range(15)]
    for i, (p, q) in enumerate(zip(pts, pts[1:])): rod(f"PalmTrunk{i}", p, q + (q - p) * .12, .060 - .0012 * i, bark, .050 - .0012 * i, 24)
    crown = pts[-1]; ball("PalmHeart", crown, .058, M("palmheart", '#6d7a3f', .8), (1, 1, 1.3))
    for k in range(13):
        a, lift = k * 2.39996, .30 + .70 * ((k * .618) % 1)
        d = Vector((math.cos(a), math.sin(a), 0)); side = Vector((-d.y, d.x, 0))
        room = min([(crown.x + 3.46) / -d.x if d.x < -.05 else 9, (2.14 - crown.y) / d.y if d.y > .05 else 9])
        L = min(.92, max(.30, room - .10))
        stem = lambda t: crown + d * L * (t - .10 * t * t) + Vector((0, 0, L * (lift * 1.15 * t - (.35 + .75 * lift) * t * t)))
        bm = bmesh.new()
        def sliver(p, q, w, up):
            n = (q - p).cross(Vector((0, 0, 1)))
            n = n.normalized() * w if n.length > 1e-6 else side * w
            v = [bm.verts.new(p + n), bm.verts.new(p - n), bm.verts.new(p + Vector((0, 0, up))), bm.verts.new(q)]
            for f in ((0, 1, 2), (0, 3, 1), (1, 3, 2), (2, 3, 0)): bm.faces.new([v[z] for z in f])
        for j in range(16): sliver(stem(j / 16), stem((j + 1.25) / 16), .0065 * (1 - .6 * j / 16), .007)
        for j in range(3, 23):
            t = j / 23; p = stem(t); tan = (stem(min(1, t + .03)) - p).normalized(); ln = .25 * L * (math.sin(math.pi * (.14 + .80 * t)) + .12)
            for s in (-1, 1):
                q = p + (side * s * .82 + tan * .58).normalized() * ln - Vector((0, 0, ln * .34))
                q.x = max(q.x, -3.53); q.y = min(q.y, 2.23)
                sliver(p, q, .0105, .004)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        add(f"PalmFrond{k}", bm, leaf)


def bed():
    """Along the front-left corner: pillows under the pin board, one long side against the front wall."""
    oak, linen, white, teal = M("bedoak", '#8a5d3b', .45), M("linen", '#e9e2d2', .95), M("sheetwhite", '#f7f4ec', .95), M("throw", '#2f7d80', .95)
    x0, x1, w, top = -3.50, -1.52, 1.36, .56; cx, y = (x0 + x1) / 2, BED_Y
    B("BedBase", (cx, y, .235), (x1 - x0 + .06, w + .06, .15), oak, .012); B("BedHead", (x0 - .055, y, .60), (.055, w + .10, .98), oak, .014)
    for k in (-1, 0, 1): B(f"BedHeadPanel{k}", (x0 - .025, y + k * w * .335, .78), (.012, w * .30, .48), M("bedoak2", '#9b6b46', .45), .006)
    B("BedFoot", (x1 + .05, y, .29), (.045, w + .08, .30), oak, .012)
    for sx in (x0 + .06, x1 - .03):
        for s in (-1, 1): rod(f"BedLeg{sx}{s}", (sx, y + s * (w / 2 - .05), .18), (sx, y + s * (w / 2 - .05), 0), .030, oak, .022)
    B("Mattress", (cx, y, .425), (x1 - x0, w, .25), white, .055)
    def cover(name, a0, a1, mat, lift, drop, nu=40, nv=56, wave=.006):
        """Cloth over the mattress between a0 and a1 along the bed, hanging over both long sides."""
        half = w / 2 + lift; r = .05; span = half - r + r * R90 + drop
        bm = bmesh.new(); g = []
        for i in range(nu + 1):
            row = []
            for j in range(nv + 1):
                xx, u = a0 + (a1 - a0) * i / nu, (2 * j / nv - 1) * span; s, d = (1 if u > 0 else -1), abs(u)
                if d < half - r: yy, zz = d, 0
                elif d < half - r + r * R90: t = (d - half + r) / r; yy, zz = half - r + r * math.sin(t), -r * (1 - math.cos(t))
                else: e = d - (half - r + r * R90); yy, zz = half + .012 * math.sin(xx * 17 + s) * min(1, e / .1), -r - e
                soft = wave * (math.sin(xx * 6.1 + u * 4.3) + .6 * math.sin(xx * 12.7 - u * 8.1 + 1.3) + .5 * math.sin(u * 15 + xx * 3.1))
                row.append(bm.verts.new((xx, y + s * yy, top - .008 + lift + zz + (soft + wave if zz == 0 else soft * .3))))
            g.append(row)
        for i in range(nu):
            for j in range(nv): bm.faces.new((g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]))
        ob = add(name, bm, mat, smooth=True)
        mod = ob.modifiers.new("Thick", 'SOLIDIFY'); mod.thickness = .016; mod.offset = -1
    cover("Duvet", x0 + .66, x1 + .012, linen, .030, .20); cover("DuvetFold", x0 + .54, x0 + .86, white, .046, .16, 12, 56, .004); cover("Throw", x1 - .56, x1 - .16, teal, .052, .24, 18, 56, .005)
    def pillow(name, c, sx, sy, h, rot, mat):
        bm = bmesh.new(); n = 20; tops = {}
        for side in (1, -1):
            g = []
            for i in range(n + 1):
                row = []
                for j in range(n + 1):
                    u, v = 2 * i / n - 1, 2 * j / n - 1; edge = i in (0, n) or j in (0, n)
                    if edge and (i, j) in tops: row.append(tops[(i, j)]); continue
                    pinch = 1 - .07 * (u * u) * (v * v) * 1.6; t = max(0, (1 - u ** 4) * (1 - v ** 4)) ** .5
                    vert = bm.verts.new((u * sx / 2 * pinch * (1 - .04 * v * v), v * sy / 2 * pinch * (1 - .04 * u * u), side * h / 2 * t))
                    if edge: tops[(i, j)] = vert
                    row.append(vert)
                g.append(row)
            for i in range(n):
                for j in range(n):
                    q = (g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]); bm.faces.new(q if side > 0 else tuple(reversed(q)))
        add(name, bm, mat, smooth=True, at=c, rot=rot)
    for s in (-1, 1):
        pillow(f"Pillow{s}", (x0 + .20, y + s * .33, top + .115), .44, .62, .19, (0, math.radians(38), s * .04), white)
        pillow(f"PillowFront{s}", (x0 + .40, y + s * .31, top + .115), .40, .58, .17, (0, math.radians(30), -s * .05), linen)
    pillow("Cushion", (x0 + .58, y + .02, top + .13), .30, .46, .14, (0, math.radians(34), 0), teal)


def drums():
    x, y = -2.60, -.12; shell, chrome, skin, brass = M("drumshell", '#1f6f78', .25, .1, .8), M("chrome", '#d9dcdd', .15, 1.0), M("skin", '#efe9dc', .7), M("cymbal", '#c9a24f', .28, 1.0)
    rubber = M("rackdark", '#14171a', .5)
    rod("DrumRug", (x, y, 0), (x, y, .010), .92, M("drumrug", '#c9b892', .95), seg=72)
    f = Vector((.85, -.52, 0)).normalized(); side = Vector((-f.y, f.x, 0)); o = Vector((x, y, .010)); Z3 = Vector((0, 0, 1))
    def drum(tag, c, r, h, axis=(0, 0, 1), lugs=8):
        ax = Vector(axis).normalized(); c = Vector(c); q = ax.to_track_quat('Z', 'Y')
        rod("Drum" + tag, c - ax * h / 2, c + ax * h / 2, r, shell, seg=56)
        for s in (-1, 1):
            rod(f"Skin{tag}{s}", c + ax * s * h / 2, c + ax * s * (h / 2 + .004), r * .97, skin, seg=56)
            ring(f"Hoop{tag}{s}", c + ax * s * h / 2, r + .004, .010, chrome, q.to_euler(), 56)
        for k in range(lugs):
            e = q @ Vector((math.cos(2 * math.pi * k / lugs), math.sin(2 * math.pi * k / lugs), 0))
            rod(f"Lug{tag}{k}", c + e * (r + .007) - ax * h * .46, c + e * (r + .007) + ax * h * .46, .0035, chrome, seg=8)
            for s in (-1, 1): rod(f"LugBox{tag}{k}{s}", c + e * (r + .006) + ax * s * h * .16, c + e * (r + .006) + ax * s * h * .30, .009, chrome, seg=10)
        return c, ax, q
    def foot(tag, p): rod("Foot" + tag, (p.x, p.y, .010), (p.x, p.y, .030), .015, rubber, .010, 14)
    def tripod(tag, base, spread=.27, collar=.34, turn=0.0):
        """Three braced legs on rubber feet, meeting at a collar on the pole."""
        base = Vector((base.x, base.y, 0))
        rod("TriCollar" + tag, base + Z3 * (collar - .02), base + Z3 * (collar + .03), .019, chrome); rod("TriHub" + tag, base + Z3 * .120, base + Z3 * .150, .017, chrome)
        for k in range(3):
            a = turn + 2 * math.pi * k / 3; e = Vector((math.cos(a), math.sin(a), 0)); p = base + e * spread
            rod(f"TriLeg{tag}{k}", base + e * .014 + Z3 * collar, p + Z3 * .026, .0078, chrome); mid = base + e * (spread * .56) + Z3 * (collar * .47)
            rod(f"TriBrace{tag}{k}", base + e * .012 + Z3 * .135, mid, .0052, chrome); foot(f"{tag}{k}", p)
    def pole(tag, base, top, lower=.62):
        base = Vector((base.x, base.y, 0))
        rod("PoleA" + tag, base + Z3 * .06, base + Z3 * lower, .0125, chrome); rod("PoleClamp" + tag, base + Z3 * (lower - .02), base + Z3 * (lower + .025), .018, chrome)
        rod("PoleB" + tag, base + Z3 * lower, base + Z3 * top, .0085, chrome); rod("PoleWing" + tag, base + Z3 * (lower + .002) + side * .018, base + Z3 * (lower + .002) + side * .040, .005, chrome)
    def cymbal(tag, c, r, flip=1):
        prof = [(.004, .0185 * flip), (.036, .0145 * flip), (.060, .0005 * flip), (r, -.0200 * flip), (r + .001, -.0182 * flip), (r, -.0165 * flip), (.061, .0040 * flip), (.038, .0180 * flip), (.004, .0220 * flip)]
        lathe("Cymbal" + tag, c, prof if flip > 0 else prof[::-1], brass, 56)
    # kick, with spurs and the rack-tom post
    kc, _, _ = drum("Kick", o + f * .30 + Z3 * .285, .28, .40, f, 10)
    for s in (-1, 1):
        p = kc + f * .10 + side * s * .270 - Z3 * .06; g = kc + f * .24 + side * s * .40; g.z = .020
        rod(f"Spur{s}", p, g, .0085, chrome); foot(f"Spur{s}", g); rod(f"SpurBox{s}", p - side * s * .01, p + side * s * .012, .020, chrome)
    post = kc - f * .04 + Z3 * .272; rod("TomPost", post, post + Z3 * .20, .015, chrome); rod("TomPostBase", post - Z3 * .006, post + Z3 * .014, .032, chrome)
    for tag, s, r, h in (("A", 1, .14, .20), ("B", -1, .15, .21)):
        c, ax, _ = drum("Tom" + tag, o + f * .24 + side * s * .175 + Z3 * .74, r, h, (-f.x * .4, -f.y * .4, 1))
        arm = post + Z3 * .185; mount = c - side * s * (r + .012); rod("TomArm" + tag, arm, mount, .010, chrome); rod("TomMount" + tag, mount - ax * .035, mount + ax * .035, .014, chrome); rod("TomBall" + tag, arm - Z3 * .012, arm + Z3 * .012, .021, chrome)
    # snare in a basket on a tripod
    sc_, _, _ = drum("Snare", o - f * .22 + side * .34 + Z3 * .60, .18, .14); sb = Vector((sc_.x, sc_.y, 0)); tripod("Snare", sb, .24, .30, .4); rod("SnarePole", sb + Z3 * .06, sb + Z3 * .47, .012, chrome)
    for k in range(3):
        a = .9 + 2 * math.pi * k / 3; e = Vector((math.cos(a), math.sin(a), 0)); rim = sb + e * .186 + Z3 * .515
        rod(f"Basket{k}", sb + Z3 * .46, rim, .0075, chrome); rod(f"BasketClaw{k}", rim, rim + Z3 * .03, .010, rubber)
    # floor tom on three legs
    fc, _, _ = drum("Floor", o - f * .20 - side * .44 + Z3 * .385, .21, .38)
    for k in range(3):
        a = .5 + 2 * math.pi * k / 3; e = Vector((math.cos(a), math.sin(a), 0)); p = fc + e * .228
        rod(f"FloorLeg{k}", (p.x, p.y, .50), (p.x, p.y, .12), .0085, chrome); g = Vector((p.x, p.y, 0)) + e * .035; rod(f"FloorLegToe{k}", (p.x, p.y, .125), (g.x, g.y, .022), .0085, chrome); foot(f"Floor{k}", g)
        for z in (.34, .43): rod(f"FloorBracket{k}{z}", fc + e * .205 + Z3 * (z - fc.z), p + Z3 * (z - fc.z), .016, chrome)
    # crash and ride on tripod stands; a proper hi-hat with two cymbals, rod and pedal
    for tag, off, z, r, turn in (("Crash", f * .12 + side * .58, 1.12, .23, .3), ("Ride", f * .10 - side * .60, 1.16, .26, 1.1)):
        b = o + off; tripod(tag, b, .28, .36, turn); pole(tag, b, z + .05); c = Vector((b.x, b.y, z)); cymbal(tag, c, r)
        rod("Felt" + tag, c + Z3 * .020, c + Z3 * .034, .016, M("feltgrey", '#4b4b4b', .95)); rod("Nut" + tag, c + Z3 * .034, c + Z3 * .050, .010, chrome)
    b = o - f * .16 + side * .70; tripod("Hat", b, .25, .34, .9); pole("Hat", b, .99, .70); c = Vector((b.x, b.y, .84)); cymbal("HatLow", c, .18, -1); cymbal("HatTop", c + Z3 * .052, .18)
    rod("HatClutch", c + Z3 * .072, c + Z3 * .105, .012, chrome); p = Vector((b.x, b.y, 0)) - f * .20; B("HatPedal", (p.x, p.y, .045), (.095, .26, .012), chrome, .004, (math.radians(-9), 0, math.atan2(f.y, f.x) - R90))
    # kick pedal and throne
    p = Vector((kc.x, kc.y, 0)) - f * .36; B("KickPedal", (p.x, p.y, .050), (.10, .28, .012), chrome, .004, (math.radians(-10), 0, math.atan2(f.y, f.x) - R90))
    beater = Vector((kc.x, kc.y, .30)) - f * .225; rod("Beater", p + f * .10 + Z3 * .06, beater, .006, chrome); ball("BeaterHead", beater, .028, M("feltgrey", '#4b4b4b', .95))
    t0 = Vector((o.x, o.y, 0)) - f * .56; rod("Throne", t0 + Z3 * .46, t0 + Z3 * .54, .165, M("leather", '#5b3622', .5), seg=48); rod("ThronePost", t0 + Z3 * .08, t0 + Z3 * .46, .016, chrome); tripod("Throne", t0, .24, .30, .7)


# ---- the rest of a beach house ----------------------------------------------------------------
def pendant():
    c = Vector((0, -.1, ROOM_H)); rod("PendantCord", c, c - Vector((0, 0, .42)), .006, M("ink", '#1d1a17', .5), seg=8)
    lathe("PendantShade", c - Vector((0, 0, .74)), [(.30, 0), (.27, .16), (.15, .27), (.05, .32), (.04, .32), (.14, .262), (.258, .155), (.288, 0)], M("rattan", '#c39a63', .9), 56)
    ball("PendantBulb", c - Vector((0, 0, .62)), .055, M("bulb", '#ffe6bd', .4, emit=1.2))


def beams():
    """Three visible faces each, butted into the ceiling and walls: no hidden faces to bleed dark edges."""
    for yy in (-2.2, -.9, .4, 1.7):
        bm = bmesh.new(); (x0, x1), z0, z1, h = ROOM_X, ROOM_H - .14, ROOM_H, .07
        v = [[bm.verts.new((x, y, z)) for y, z in ((yy - h, z1), (yy - h, z0), (yy + h, z0), (yy + h, z1))] for x in (x0, x1)]
        for k in range(3): bm.faces.new((v[0][k], v[0][k + 1], v[1][k + 1], v[1][k]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        ob = add(f"Beam{yy}", bm, M("beam", '#d9c4a0', .7))
        if ob.data.polygons[1].normal.z > 0: ob.data.flip_normals()


def furnish():
    COL["cur"] = "DecorB"; clock(); sideboard(); projector(); piano(); palm_tree()
    COL["cur"] = "DecorL"; drums(); guitar(); bed(); pinboard(); banners()
    COL["cur"] = "DecorR"; globe(); screen(); rack(); desk(); certificates()
    COL["cur"] = "Shell"; pendant(); beams()
