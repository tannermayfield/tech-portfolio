"""Everything in the room besides the shell and the TV. exec'd by build_room.py with its globals.

Beach house, present day, with collected vintage pieces. Nothing here is interactive yet:
no object carries an object_id, so the web app cannot pick it.

Zones (Blender metres; the visitor stands in the middle of the room, (0, -0.55), and turns all the way round):
  back wall   guitar in the corner | piano with the radio on it, About Me board above | TV, clock above | bookshelf | server rack in the corner
  left wall   window, drums | bed between two nightstands
  front wall  sports wall over the bed | coat stand | door | waste bin | L-shaped desk round the corner
  right wall  framed awards over the desk | globe | projection screen, a beanbag facing it
  middle      a sofa facing the TV, just behind the visitor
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
BED_W = 1.44                                        # a little wider than before; the drums still have room
BED_Y = ROOM_Y[0] + .02 + .46 + .05 + .05 + BED_W / 2     # the left nightstand, a gap, then the bed's head board
STAND_X = ROOM_X[0] + .015 + .21                     # nightstands: .42 deep against the left wall
STANDS = {"L": BED_Y - BED_W / 2 - .10 - .23, "R": BED_Y + BED_W / 2 + .10 + .23}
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
    """The room clock above the TV. Face and case are baked; the hands are separate nodes."""
    c = Vector((0.0, ROOM_Y[1] - 0.03, 2.06)); wood, cream, ink = M("teak", '#7a4a2a', .4), M("clockface", '#f3ead6', .6), M("ink", '#1d1a17', .5)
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


def bookshelf():
    """A tall, narrow open bookshelf where the radio table stood: books, a shell and a succulent."""
    x, w, d, h, t = 1.62, .62, .30, 1.84, .022; y = ROOM_Y[1] - .005 - d / 2
    wood, back = M("shelfoak", '#8f6544', .45), M("shelfback", '#6b4a31', .6)
    for s in (-1, 1): B(f"ShelfSide{s}", (x + s * (w / 2 - t / 2), y, h / 2), (t, d, h), wood, .003)
    B("ShelfTop", (x, y, h - t / 2), (w, d, t), wood, .003)
    B("ShelfBack", (x, y + d / 2 - .006, h / 2), (w - 2 * t, .012, h - .01), back, 0)
    B("ShelfKick", (x, y - d / 2 + .02, .04), (w - 2 * t, .018, .08), wood, .002)
    tops = [.10, .445, .79, 1.135, 1.48, h - t]                     # each board's top, and the shelf's ceiling
    for i, z in enumerate(tops[:-1]): B(f"ShelfBoard{i}", (x, y, z - t / 2), (w - 2 * t, d - .014, t), wood, .002)
    seed = [7]
    def rnd():                                                   # repeatable, so a re-run lays the same books
        seed[0] = (seed[0] * 1103515245 + 12345) % 2147483648; return seed[0] / 2147483648
    inks = ('#2f4a57', '#7a3b2e', '#c9a66b', '#3d5a40', '#8c6d4f', '#d8cdb8', '#1f3a4d', '#a2523a', '#5b6b73', '#e0b45a', '#6b4a63', '#2a2a2a', '#9fb4a8')
    front, inner = y - d / 2 + .012, w - 2 * t - .01
    for i, (z0, z1) in enumerate(zip(tops, tops[1:])):
        room_, at, k = z1 - z0 - t, x - inner / 2, 0
        stop = x + inner / 2 - (.17 if i in (1, 4) else 0)            # two shelves keep a little space for things
        while True:
            th, hh, dd, ink = .022 + rnd() * .028, room_ * (.62 + rnd() * .28), .15 + rnd() * .07, inks[int(rnd() * len(inks))]
            if at + th > stop: break
            B(f"Book{i}_{k}", (at + th / 2, front + dd / 2, z0 + hh / 2), (th, dd, hh), M("book" + ink, ink, .7), .0015)
            at += th + .0015; k += 1
            if i == 2 and k == 6: break                                    # a short row, then a stack lying down
        if i == 2:
            zz = z0
            for j in range(4):
                tw, tt, ink = .20 - j * .015, .028 + rnd() * .012, inks[(j * 5 + 2) % len(inks)]
                B(f"BookFlat{j}", (x + inner / 2 - .12 + (rnd() - .5) * .012, front + .085, zz + tt / 2), (tw, .16, tt), M("book" + ink, ink, .7), .0015)
                zz += tt + .001
        if i == 1:                                                         # a shell
            ball("ShelfShell", (x + inner / 2 - .08, front + .07, z0 + .035), .05, M("shell", '#efe2cf', .45), (1.25, 1.0, .65), (0, 0, .5))
            for j in range(6): rod(f"ShellRib{j}", (x + inner / 2 - .08 - .055 + j * .022, front + .025, z0 + .012), (x + inner / 2 - .08, front + .115, z0 + .06), .0035, M("shellrib", '#e3cdb0', .5), seg=6)
        if i == 4:                                                         # a succulent in a little pot
            px = x + inner / 2 - .085
            lathe("SucculentPot", (px, front + .08, z0), [(0, 0), (.045, 0), (.058, .085), (.062, .09), (.052, .09), (0, .08)], M("terracotta", '#c0714b', .8), 32)
            for j in range(9):
                a = j * 2.4; r = .02 + .004 * j
                ball(f"Succulent{j}", (px + r * math.cos(a), front + .08 + r * math.sin(a), z0 + .10 + .006 * (9 - j)), .022, M("succulent", '#6f9a74', .6), (1.0, .55, .45), (0, .9, a))


def radio(rx, y, top):
    """The vintage tabletop radio, on the piano's right end."""
    brass = M("brass", '#b9975a', .3, 1.0)
    B("RadioBody", (rx, y, top + .15), (.44, .22, .30), M("walnut", '#6a4128', .38), .05)
    B("RadioFace", (rx - .08, y - .109, top + .15), (.22, .012, .22), M("grille", '#c9b48a', .95), .01)
    for k in range(7): rod(f"RadioSlat{k}", (rx - .18, y - .118, top + .07 + k * .027), (rx + .02, y - .118, top + .07 + k * .027), .0035, M("walnut2", '#7d5033', .4), seg=8)
    rod("RadioDial", (rx + .125, y - .108, top + .2), (rx + .125, y - .120, top + .2), .055, M("clockface", '#f3ead6', .6), seg=40)
    ring("RadioDialRing", (rx + .125, y - .120, top + .2), .055, .006, brass, (R90, 0, 0))
    for k in (-1, 1): rod(f"RadioKnob{k}", (rx + .125 + k * .04, y - .108, top + .085), (rx + .125 + k * .04, y - .135, top + .085), .018, M("bakelite", '#33241a', .3), seg=24)


def rack():
    """Server rack: data pipelines on top, application databases below, each title above its drawers."""
    x, y, w, d, h = 3.27, ROOM_Y[1] - .34, .62, .62, 1.96; steel, dark = M("racksteel", '#23282d', .45, .6), M("rackdark", '#14171a', .5)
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
    placed(spot(-3.30, 1.99, 0, math.radians(-40), (x, y)), build)      # in the back corner, facing out into the room


PIANO_X = -2.10                                       # the upright's centre, against the back wall: the guitar has the corner


def piano():
    # a satin finish: it shouldn't mirror the room
    x, y, w = -3.60 + .31, -1.55, 1.46; black, ivory, wood = M("pianoblackmatt", '#17120f', .45, coat=.10), M("ivory", '#f4efe2', .35), M("pianomatt", '#4a2b1b', .60)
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
        bx = x + .30                                   # the bench is pushed in, its seat under the keys
        B("BenchTop", (bx, y, .50), (.36, .74, .07), M("leather", '#5b3622', .5), .018)
        for sx in (-1, 1):
            for sy in (-1, 1): rod(f"BenchLeg{sx}{sy}", (bx + sx * .14, y + sy * .31, .47), (bx + sx * .15, y + sy * .33, 0), .022, wood, .016)
    placed(spot(PIANO_X, ROOM_Y[1] - .31, 0, -R90, (x, y)), build)         # against the back wall, left of the TV
    radio(PIANO_X + .48, ROOM_Y[1] - .20, 1.23)                            # on the lid, at its right end


def corkboard():
    """The pin board above the piano, to become an About Me board."""
    x, y, z, W, H = PIANO_X, ROOM_Y[1], 2.04, 1.30, .86; teak, ink = M("teak", '#7a4a2a', .4), M("ink", '#1d1a17', .5)
    B("PinFrame", (x, y - .018, z), (W, .036, H), teak, .008); B("PinCork", (x, y - .034, z), (W - .08, .012, H - .08), M("cork", '#c69a66', .98), 0)
    B("PinHeader", (x, y - .0415, z + .30), (.46, .003, .11), M("note#f7f2e6", '#f7f2e6', .9), 0)
    words("PinHeaderT", "ABOUT ME", .058, ink, (x, y - .0435, z + .296), FACE_S, .0006)
    for s in (-1, 1): ball(f"PinHead{s}", (x + s * .20, y - .049, z + .335), .010, M("pin0", '#b5182f', .3))
    notes = ((-.46, .10, '#f5d76e', .06), (-.19, .12, '#8fd0c7', -.05), (.19, .11, '#f2a38c', .04), (.46, .10, '#f5d76e', -.07), (-.38, -.14, '#f2a38c', -.04),
             (-.10, -.12, '#f7f2e6', .05), (.14, -.15, '#8fd0c7', .03), (.42, -.13, '#f7f2e6', -.05), (-.24, -.31, '#8fd0c7', .07), (.28, -.31, '#f5d76e', .02))
    for i, (dx, dz, c, a) in enumerate(notes):
        B(f"Note{i}", (x + dx, y - .041, z + dz), (.15, .003, .15), M("note" + c, c, .9), 0, (0, a, 0))
        ball(f"Pin{i}", (x + dx, y - .049, z + dz + .058), .010, M("pin%d" % (i % 3), ('#b5182f', '#13274f', '#e8a21c')[i % 3], .3))


# ---- right wall -------------------------------------------------------------------------
def screen():
    x, y, w, h, z = 3.57, .645, 1.70, .96, 1.64
    rod("ScreenCase", (x - .03, y - w / 2 - .07, z + h / 2 + .10), (x - .03, y + w / 2 + .07, z + h / 2 + .10), .045, M("whitemetal", '#eceae4', .4), seg=28)
    B("ScreenBlack", (x, y, z), (.006, w, h + .16), M("screenblack", '#15171a', .9), 0)
    B("ScreenWhite", (x - .005, y, z), (.006, w - .08, h), M("screenwhite", '#f2f1ec', .85), 0)
    rod("ScreenBar", (x - .004, y - w / 2 - .02, z - h / 2 - .09), (x - .004, y + w / 2 + .02, z - h / 2 - .09), .015, M("screenblack", '#15171a', .9))


def beanbag():
    """A slouchy beanbag where the projector stood, turned toward the screen."""
    c, mat, U, V = Vector((2.02, .64, 0)), M("beanbag", '#b8643f', .9), 48, 24
    def at(j, i):
        th, ph = math.pi * j / V, 2 * math.pi * i / U
        x, y, z = math.sin(th) * math.cos(ph), math.sin(th) * math.sin(ph), math.cos(th)
        h = (z + 1) / 2                                                   # 0 underneath, 1 on top
        wide = 1 + .14 * (1 - h) ** 2 + .016 * math.sin(6 * ph + 4 * th) * math.sin(th)
        back = max(0., -x) ** 1.5                                         # the back rises like a chair's
        top = .34 + .42 * back - .06 * max(0., x)
        seat = .18 * math.exp(-((x - .10) ** 2 / .14 + y * y / .28)) * max(0., z)
        crease = .012 * math.sin(9 * ph) * max(0., z) * (1 - max(0., z))   # puckered where the panels meet
        return c + Vector((.50 * x * wide, .50 * y * wide, max(0., top * h ** 1.6 - seat + crease)))
    bm = bmesh.new(); topv, botv = bm.verts.new(at(0, 0)), bm.verts.new(at(V, 0))
    g = [[bm.verts.new(at(j, i)) for i in range(U)] for j in range(1, V)]
    for i in range(U):
        k = (i + 1) % U
        bm.faces.new((topv, g[0][i], g[0][k])); bm.faces.new((botv, g[-1][k], g[-1][i]))
        for q, n in zip(g, g[1:]): bm.faces.new((q[i], n[i], n[k], q[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    add("Beanbag", bm, mat, smooth=True)


def waste_bin():
    """A brushed-steel waste bin between the desk and the door, with a crumpled note or two."""
    x, y = 1.40, ROOM_Y[0] + .23; steel, paper = M("binsteel", '#b9bdbf', .3, 1.0), M("paper", '#f6f1e4', .9)
    lathe("Bin", (x, y, 0), [(0, .003), (.118, .003), (.124, 0), (.152, .405), (.157, .412), (.153, .420), (.147, .413), (.142, .404), (.114, .012), (0, .012)], steel, 48)
    for k, (dx, dy, z, r) in enumerate(((.035, -.02, .390, .046), (-.045, .035, .372, .040))):
        ob = ball(f"BinPaper{k}", (x + dx, y + dy, z), r, paper)
        for i, v in enumerate(ob.data.vertices):
            h = math.sin((i + 7 * k) * 12.9898) * 43758.5453; v.co *= .80 + .32 * (h - math.floor(h))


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
    # at the right end: a lamp and a photograph, both facing the chair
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


# ---- globe, bed, drums ----------------------------------------------------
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
    c, r = Vector((3.07, -.80, .78)), .345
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
    ob.rotation_euler = (math.radians(12), 0, math.radians(-245))               # Americas toward the middle of the room
    walnut, brass = M("walnut", '#6a4128', .38), M("brass", '#b9975a', .3, 1.0)
    ring("GlobeMeridian", c, r + .034, .010, brass, (R90, 0, math.radians(20)))
    ring("GlobeHorizon", c, r + .068, .030, walnut); ring("GlobeHorizonInlay", c + Vector((0, 0, .029)), r + .068, .006, brass)
    for k in range(4):
        a = math.pi / 4 + k * R90; d = Vector((math.cos(a), math.sin(a), 0))
        rod(f"GlobeLeg{k}", c + d * (r + .068) - Vector((0, 0, .01)), Vector((c.x, c.y, 0)) + d * (r + .02), .030, walnut, .018)
        rod(f"GlobeBrace{k}", (c.x, c.y, .20), Vector((c.x, c.y, .20)) + d * (r + .02), .014, walnut)
    ball("GlobeFinial", (c.x, c.y, .20), .04, brass)


def pillow(name, c, sx, sy, h, rot, mat):
    """A plump pillow: sx by sy, h thick (local Z), pinched at the corners."""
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


def bed():
    """Head against the left wall, between two nightstands; a little off the front wall."""
    oak, linen, white, teal = M("bedoak", '#8a5d3b', .45), M("linen", '#e9e2d2', .95), M("sheetwhite", '#f7f4ec', .95), M("throw", '#2f7d80', .95)
    x0, x1, w, top = -3.50, -1.52, BED_W, .56; cx, y = (x0 + x1) / 2, BED_Y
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
    for s in (-1, 1):
        pillow(f"Pillow{s}", (x0 + .20, y + s * .35, top + .115), .44, .62, .19, (0, math.radians(38), s * .04), white)
        pillow(f"PillowFront{s}", (x0 + .40, y + s * .33, top + .115), .40, .58, .17, (0, math.radians(30), -s * .05), linen)
    pillow("Cushion", (x0 + .58, y + .02, top + .13), .30, .46, .14, (0, math.radians(34), 0), teal)


def table_lamp(tag, x, y, top):
    """A sea-glass lamp with a linen drum shade (its bulb and shade glow at night)."""
    brass = M("brass", '#b9975a', .3, 1.0)
    lathe(f"Lamp{tag}Base", (x, y, top), [(0, 0), (.060, 0), (.068, .02), (.078, .08), (.074, .15), (.052, .20), (.020, .235), (.016, .245), (0, .245)], M("seaglass", '#8fb9b1', .25, coat=.5), 48)
    rod(f"Lamp{tag}Stem", (x, y, top + .24), (x, y, top + .36), .006, brass, seg=12)
    lathe(f"Lamp{tag}Shade", (x, y, top + .25), [(.125, 0), (.100, .19), (.098, .19), (.122, 0)], M("lampshade", '#f1e6cf', .9), 56)
    ball(f"Lamp{tag}Bulb", (x, y, top + .33), .030, M("bulb", '#ffe6bd', .4, emit=1.2))
    ball(f"Lamp{tag}Finial", (x, y, top + .452), .012, brass)


def nightstands():
    """A walnut nightstand each side of the bed: a lamp in its back corner and a photograph in front of it.
    Left (by the front wall): Tanner and his wife. Right (toward the drums): Tanner and his siblings."""
    oak, oak2, brass, top = M("bedoak", '#8a5d3b', .45), M("bedoak2", '#9b6b46', .45), M("brass", '#b9975a', .3, 1.0), .57
    for tag, out, photo, size, facing in (("L", -1, PHOTO_DESK_LEFT, (.192, .256), 37), ("R", 1, PHOTO_RADIO, (.177, .236), 10)):
        x, y = STAND_X, STANDS[tag]
        B(f"Stand{tag}Body", (x, y, .375), (.40, .44, .35), oak, .010)
        B(f"Stand{tag}Top", (x, y, top - .015), (.42, .46, .03), oak, .006)
        for k, z in enumerate((.465, .29)):
            B(f"Stand{tag}Drawer{k}", (x + .201, y, z), (.012, .40, .155), oak2, .004)
            rod(f"Stand{tag}Pull{k}", (x + .206, y, z + .03), (x + .224, y, z + .03), .010, brass, seg=16)
        for sx in (-1, 1):
            for sy in (-1, 1): rod(f"Stand{tag}Leg{sx}{sy}", (x + sx * .16, y + sy * .18, .21), (x + sx * .175, y + sy * .195, 0), .017, oak, .011)
        table_lamp(tag, ROOM_X[0] + .145, y + out * .095, top)
        table_frame(f"BedPhoto{tag}", photo, *size, x + .085, y - out * .08, top, facing, colour='#17191c' if tag == "L" else '#8a5a34')


def drums():
    """In front of the window, toward the back corner, facing the middle of the room. The round rug is sized
    to the kit afterwards, so every foot and stand is on it."""
    had = set(sc().collection.all_objects)
    x, y = -2.58, .39; shell, chrome, skin, brass = M("drumshell", '#1f6f78', .25, .1, .8), M("chrome", '#d9dcdd', .15, 1.0), M("skin", '#efe9dc', .7), M("cymbal", '#c9a24f', .28, 1.0)
    rubber = M("rackdark", '#14171a', .5)
    f = Vector((0 - x, -.55 - y, 0)).normalized(); side = Vector((-f.y, f.x, 0)); o = Vector((x, y, .010)); Z3 = Vector((0, 0, 1))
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
    b = o - f * .16 + side * .66; tripod("Hat", b, .24, .34, .9); pole("Hat", b, .99, .70); c = Vector((b.x, b.y, .84)); cymbal("HatLow", c, .18, -1); cymbal("HatTop", c + Z3 * .052, .18)
    rod("HatClutch", c + Z3 * .072, c + Z3 * .105, .012, chrome); p = Vector((b.x, b.y, 0)) - f * .20; B("HatPedal", (p.x, p.y, .045), (.095, .26, .012), chrome, .004, (math.radians(-9), 0, math.atan2(f.y, f.x) - R90))
    # kick pedal and throne
    p = Vector((kc.x, kc.y, 0)) - f * .36; B("KickPedal", (p.x, p.y, .050), (.10, .28, .012), chrome, .004, (math.radians(-10), 0, math.atan2(f.y, f.x) - R90))
    beater = Vector((kc.x, kc.y, .30)) - f * .225; rod("Beater", p + f * .10 + Z3 * .06, beater, .006, chrome); ball("BeaterHead", beater, .028, M("feltgrey", '#4b4b4b', .95))
    t0 = Vector((o.x, o.y, 0)) - f * .56; rod("Throne", t0 + Z3 * .46, t0 + Z3 * .54, .165, M("leather", '#5b3622', .5), seg=48); rod("ThronePost", t0 + Z3 * .08, t0 + Z3 * .46, .016, chrome); tripod("Throne", t0, .24, .30, .7)
    reach = max((Vector(((ob.matrix_basis @ v.co).x - x, (ob.matrix_basis @ v.co).y - y)).length for ob in sc().collection.all_objects if ob not in had for v in ob.data.vertices))
    rod("DrumRug", (x, y, 0), (x, y, .010), reach + .05, M("drumrug", '#c9b892', .95), seg=72)
    print("drum rug radius", round(reach + .05, 3))


# ---- the middle and the front wall --------------------------------------------------------------
def couch():
    """A low sofa facing the TV with its back to the door; the visitor stands just in front of it."""
    fabric, cushion, wood = M("sofa", '#c9b99d', .95), M("sofacushion", '#d4c6ac', .95), M("walnut", '#6a4128', .38)
    W, y0, y1 = 2.10, -1.27, -2.17; yc, D = (y0 + y1) / 2, y0 - y1
    for sx in (-1, 1):
        for yy, sy in ((y0 - .08, 1), (y1 + .08, -1)): rod(f"SofaLeg{sx}{sy}", (sx * (W / 2 - .10), yy, .16), (sx * (W / 2 - .07), yy + sy * .03, 0), .022, wood, .013)
    B("SofaBase", (0, yc, .25), (W - .02, D, .18), fabric, .03)
    for s in (-1, 1): B(f"SofaArm{s}", (s * (W / 2 - .085), yc, .44), (.17, D, .40), fabric, .05)
    B("SofaBack", (0, y1 + .09, .52), (W - .30, .18, .56), fabric, .045)
    cw = (W - .34) / 3
    for k in (-1, 0, 1):
        B(f"SofaSeat{k}", (k * cw, (y0 + y1 + .18) / 2 + .015, .40), (cw - .01, D - .17, .12), cushion, .045)
        B(f"SofaCushion{k}", (k * cw, y1 + .27, .63), (cw - .012, .15, .35), cushion, .055, (math.radians(13), 0, 0))
    pillow("SofaPillowL", (-W / 2 + .36, y1 + .40, .60), .42, .40, .13, (math.radians(-72), 0, math.radians(-8)), M("throw", '#2f7d80', .95))
    pillow("SofaPillowR", (W / 2 - .36, y1 + .40, .60), .42, .40, .13, (math.radians(-72), 0, math.radians(8)), M("pillowsand", '#d79a52', .95))


def coat_rack():
    """A walnut coat and hat stand between the door and the bed, with a straw sun hat on it."""
    x, y, wood, brass = -1.12, ROOM_Y[0] + .28, M("walnut", '#6a4128', .38), M("brass", '#b9975a', .3, 1.0)
    rod("CoatPole", (x, y, .05), (x, y, 1.80), .019, wood); ball("CoatFinial", (x, y, 1.82), .030, wood)
    rod("CoatCollar", (x, y, .36), (x, y, .44), .026, brass)
    for k in range(3):
        e = Vector((math.cos(R90 + 2 * math.pi * k / 3), math.sin(R90 + 2 * math.pi * k / 3), 0))
        rod(f"CoatLeg{k}", Vector((x, y, .40)) + e * .02, Vector((x, y, 0)) + e * .25, .015, wood, .011)
    tips = {}
    for tier, z in ((0, 1.70), (1, 1.50)):
        for k in range(4):
            a = math.pi / 4 * (1 + tier) + R90 * k; e = Vector((math.cos(a), math.sin(a), 0)); p = Vector((x, y, z))
            bend = p + e * .10 + Vector((0, 0, .03)); tip = p + e * .12 + Vector((0, 0, .085))
            rod(f"CoatHook{tier}{k}", p + e * .015, bend, .0075, brass, seg=10); rod(f"CoatHookUp{tier}{k}", bend, tip, .0075, brass, seg=10)
            ball(f"CoatHookTip{tier}{k}", tip, .012, brass); tips[(tier, k)] = (tip, e)
    tip, e = tips[(0, 0)]                                                 # a straw hat, crown out, on the hook toward the room
    axis = (e * math.cos(.35) + Vector((0, 0, math.sin(.35)))).normalized()
    hat = lambda: (lathe("StrawHat", (0, 0, 0), [(.215, 0), (.205, .008), (.10, .016), (.092, .030), (.090, .070), (.080, .098), (.050, .110), (0, .112)], M("straw", '#d8bd86', .9), 48),
                   ring("StrawHatBand", (0, 0, .034), .0915, .009, M("hatband", '#2a3d52', .8)))
    placed(Matrix.Translation(tip + e * .02 - Vector((0, 0, .12))) @ axis.to_track_quat('Z', 'Y').to_matrix().to_4x4(), hat)


def sports_wall():
    """Baseball and basketball things on the wall over the bed, under three team pennants. Plain type, no logos:
    Braves, BYU Cougars, Utah Jazz. Columns, as seen from the room, left to right: cap and glove | hoop and bat | cleats and ball."""
    w, A, H_, C = ROOM_Y[0], -1.80, -2.42, -3.04
    black, white = M("rackdark", '#14171a', .5), M("netwhite", '#f1f0ea', .8)
    brass, orange = M("brass", '#b9975a', .3, 1.0), M("hooporange", '#e0592a', .4, .3)
    for x, name, base, band in ((A, "BRAVES", '#13274f', '#b5182f'), (H_, "COUGARS", '#0a2a5e', '#e9edf2'), (C, "JAZZ", '#2b1a55', '#e8a21c')):
        L, H, z = .62, .23, 2.33                                              # felt pennants, the hoist on the left
        plate("Pennant" + name, [(-L / 2, H / 2), (-L / 2, -H / 2), (L / 2, 0)], .005, M("felt" + name, base, .95), (x, w + .006, z), FACE_N, .001)
        B("PennantBand" + name, (x + L / 2 - .028, w + .0095, z), (.056, .003, H - .004), M("band" + name, band, .95), 0)
        words("PennantTxt" + name, name, .060 if len(name) < 7 else .052, M("btext", '#f4efe4', .9), (x + .035, w + .0095, z - .004), FACE_N, .0008)
        for s in (-1, 1): ball(f"PennantPin{name}{s}", (x + L / 2 - .014, w + .013, z + s * (H / 2 - .02)), .007, brass)
    # the hoop: backboard, shooter's square, rim on its bracket, a net of crossing cords
    zb = 1.91
    B("HoopBoard", (H_, w + .035, zb), (.62, .018, .42), M("hoopboard", '#f4f4f1', .3), .005)
    for s in (-1, 1):
        B(f"HoopEdgeV{s}", (H_ + s * .304, w + .045, zb), (.012, .004, .42), black, 0); B(f"HoopEdgeH{s}", (H_, w + .045, zb + s * .204), (.62, .004, .012), black, 0)
        B(f"HoopSqV{s}", (H_ + s * .095, w + .045, zb - .095), (.010, .004, .15), orange, 0); B(f"HoopSqH{s}", (H_, w + .045, zb - .095 + s * .07), (.20, .004, .010), orange, 0)
    zr, cy = zb - .17, w + .19
    B("HoopPlate", (H_, w + .050, zr - .01), (.13, .012, .09), orange, .003); B("HoopBracket", (H_, w + .066, zr), (.07, .024, .012), orange, .002)
    for s in (-1, 1): rod(f"HoopBrace{s}", (H_ + s * .045, w + .056, zr - .05), (H_ + s * .06, w + .10, zr - .004), .005, orange, seg=10)
    ring("HoopRim", (H_, cy, zr), .115, .0075, orange, seg=48)
    n, zm, zl = 12, zr - .11, zr - .22
    P = lambda r, a, z: Vector((H_ + r * math.cos(a), cy + r * math.sin(a), z))
    for k in range(n):
        a, mid = 2 * math.pi * k / n, 2 * math.pi * (k + .5) / n
        for j, (p, q) in enumerate(((P(.112, a, zr - .006), P(.090, mid, zm)), (P(.112, a + 2 * math.pi / n, zr - .006), P(.090, mid, zm)),
                                    (P(.090, mid, zm), P(.074, a, zl)), (P(.090, mid, zm), P(.074, a + 2 * math.pi / n, zl)))):
            rod(f"Net{k}_{j}", p, q, .0022, white, seg=5)
    # the bat, knob on the left, on two pegs under the hoop
    zbat, prof = 1.30, [(0, 0), (.021, 0), (.024, .007), (.022, .016), (.0125, .028), (.0125, .27), (.015, .38), (.021, .48), (.029, .60), (.0335, .72), (.0335, .80), (.030, .832), (.018, .839), (0, .840)]
    bx = H_ + .42
    lathe("Bat", (bx, w + .05, zbat), prof, M("batash", '#d7b98a', .35, coat=.3), 32).rotation_euler = (0, -R90, 0)
    lathe("BatGrip", (bx, w + .05, zbat), [(0, .03), (.0137, .03), (.0137, .24), (0, .24)], black, 32).rotation_euler = (0, -R90, 0)
    for s, r_ in ((1, .0125), (-1, .031)): rod(f"BatPeg{s}", (H_ + s * .25, w, zbat - r_ - .007), (H_ + s * .25, w + .08, zbat - r_ - .007), .007, black, seg=12)
    # the cap, crown out, hanging with its bill down
    def cap():
        navy, red = M("capnavy", '#1c2b48', .8), M("capred", '#b5182f', .75)
        lathe("CapCrown", (0, 0, 0), [(.098, 0), (.098, .018), (.092, .052), (.076, .082), (.048, .100), (.016, .107), (0, .108)], navy, 48)
        ball("CapButton", (0, 0, .108), .011, red)
        for k in range(6): rod(f"CapSeam{k}", (.097 * math.cos(k * math.pi / 3), .097 * math.sin(k * math.pi / 3), .02), (.012 * math.cos(k * math.pi / 3), .012 * math.sin(k * math.pi / 3), .1075), .0016, red, seg=5)
        plate("CapBill", [(-.088 * math.cos(math.pi * k / 12), .05 + .14 * math.sin(math.pi * k / 12)) for k in range(13)], .006, red, (0, 0, .004), (0, 0, 0), .002)
    hang = Matrix(((1, 0, 0), (0, 0, 1), (0, -1, 0))).to_4x4()          # local Z (crown) to the room, local Y (bill) down
    placed(Matrix.Translation((A, w + .006, 1.99)) @ hang @ Matrix.Rotation(math.radians(18), 4, 'X'), cap)
    # the glove, a ball in its pocket, on a peg
    cg, leather, dark = Vector((A, w + .07, 1.47)), M("glove", '#9a5a2b', .55), M("glovelace", '#4b2a14', .6)
    rod("GlovePeg", (A, w, cg.z + .10), (A, w + .06, cg.z + .10), .007, black, seg=12)
    ball("GlovePalm", cg, .10, leather, (1.0, .42, 1.15))
    for k, dx in enumerate((-.072, -.024, .024, .072)):
        tip = cg + Vector((dx * 1.08, -.004, .215 - abs(dx) * .45))
        rod(f"GloveFinger{k}", cg + Vector((dx, 0, .06)), tip, .029, leather, .025); ball(f"GloveTip{k}", tip, .025, leather)
    thumb = cg + Vector((.158, 0, .075)); rod("GloveThumb", cg + Vector((.085, .005, -.04)), thumb, .030, leather, .024); ball("GloveThumbTip", thumb, .024, leather)
    plate("GloveWeb", [(-.085, -.005), (-.150, .070), (-.098, .185), (-.070, .110)], .014, dark, (cg.x, cg.y - .004, cg.z), FACE_N, .004)
    for k in range(3): rod(f"GloveWebLace{k}", cg + Vector((.09 + k * .02, .012, .07 + k * .035)), cg + Vector((.075 + k * .012, .012, .095 + k * .035)), .0035, M("glovelace2", '#d9c9a8', .6), seg=6)
    B("GloveWrist", cg + Vector((0, .02, -.125)), (.15, .05, .05), dark, .015)
    cb = cg + Vector((.01, .055, .03)); red = M("seamred", '#b8242c', .6)
    ball("Baseball", cb, .037, M("baseballwhite", '#f3efe4', .6))
    ring("BaseballSeamA", cb, .0372, .0018, red, (.6, .3, 0), 40); ring("BaseballSeamB", cb, .0372, .0018, red, (-.6, .3, R90), 40)
    # the cleats, hanging toe down by their laces
    def cleat(tag):
        navy, sole = M("capnavy", '#1c2b48', .8), M("rackdark", '#14171a', .5)
        outline = [(.135 * math.cos(a), (.05 if math.cos(a) > 0 else .042) * math.sin(a)) for a in (2 * math.pi * k / 24 for k in range(24))]
        plate(f"Cleat{tag}Sole", outline, .012, M("cleatwhite", '#eef0f0', .5), (0, 0, .006), (0, 0, 0), .002)
        ball(f"Cleat{tag}Upper", (.005, 0, .045), .1, M("cleatblack", '#1e2023', .45), (1.32, .45, .50))
        rod(f"Cleat{tag}Collar", (-.075, 0, .060), (-.075, 0, .098), .036, M("cleatblack", '#1e2023', .45))
        for s in (-1, 1): B(f"Cleat{tag}Stripe{s}", (-.005, s * .043, .05), (.11, .012, .016), M("cleatwhite", '#eef0f0', .5), .004, (0, .5, 0))
        for k in range(4): rod(f"Cleat{tag}Lace{k}", (.02 + k * .022, -.02, .092 - k * .004), (.02 + k * .022, .02, .092 - k * .004), .003, M("cleatwhite", '#eef0f0', .5), seg=6)
        for k, (sx, sy) in enumerate(((.10, .025), (.10, -.025), (.05, .03), (.05, -.03), (-.09, .022), (-.09, -.022))):
            rod(f"Cleat{tag}Spike{k}", (sx, sy, 0), (sx, sy, -.012), .006, sole, .002, 8)
    profile = Matrix(((0, 0, 1), (0, 1, 0), (-1, 0, 0))).to_4x4()      # local X (toe) down, the upper toward +X: the side faces the room
    rod("CleatPeg", (C, w, 2.02), (C, w + .07, 2.02), .007, black, seg=12)
    for s in (-1, 1):                                                     # soles out, toes down, hanging from one peg
        o = Vector((C + s * .115, w + .062, 1.80))
        placed(Matrix.Translation(o) @ Matrix.Rotation(s * .10, 4, 'Y') @ Matrix.Rotation(math.pi if s > 0 else 0, 4, 'Z') @ profile, lambda: cleat("L" if s < 0 else "R"))
        rod(f"CleatLace{s}", (C, w + .062, 2.022), o + Vector((-s * .085, 0, .072)), .0025, M("cleatwhite", '#eef0f0', .5), seg=6)
    # the basketball, in a wall claw
    cb = Vector((C, w + .135, 1.27)); seam = M("seam", '#1d1a17', .6)
    ring("BallHolder", cb - Vector((0, 0, .082)), .086, .006, black); rod("BallHolderArm", (C, w, cb.z - .082), (C, w + .052, cb.z - .082), .008, black, seg=12)
    ball("Basketball", cb, .12, M("basketball", '#cf5e26', .7))
    for k, rot in enumerate(((R90, 0, 0), (R90, 0, R90), (0, 0, 0))): ring(f"BallSeam{k}", cb, .1205, .0026, seam, rot, 56)


def door():
    """The way in: a walnut four-panel door in the front wall, cream casing, a brass lever."""
    y, x0, x1, top = ROOM_Y[0], -.46, .46, 2.06
    walnut, walnut2, trim, brass = M("doorwalnut", '#7d5033', .42), M("doorwalnut2", '#87593a', .42), M("windowtrim", '#efe9dd', .5), M("brass", '#b9975a', .3, 1.0)
    B("DoorSlab", (0, y + .016, top / 2 + .004), (x1 - x0, .032, top - .008), walnut, .004)
    for (z0, z1) in ((.16, .88), (1.00, 1.90)):
        for s in (-1, 1): B(f"DoorPanel{z0}{s}", (s * .195, y + .036, (z0 + z1) / 2), (.30, .008, z1 - z0), walnut2, .006)
    # the legs stop under the head, which stands 4 mm proud of them: pieces that share space bake dark where they overlap
    B("DoorCasingL", (x0 - .035, y + .011, top / 2), (.07, .022, top), trim, .003)
    B("DoorCasingR", (x1 + .035, y + .011, top / 2), (.07, .022, top), trim, .003)
    B("DoorCasingTop", (0, y + .013, top + .0375), (x1 - x0 + .16, .026, .075), trim, .003)
    xh = x0 + .075
    rod("DoorRose", (xh, y + .03, 1.0), (xh, y + .045, 1.0), .027, brass, seg=32); rod("DoorNeck", (xh, y + .045, 1.0), (xh, y + .075, 1.0), .009, brass, seg=16)
    rod("DoorLever", (xh - .005, y + .075, 1.0), (xh + .115, y + .075, 1.0), .0095, brass, seg=16)
    for z in (.25, 1.0, 1.80): B(f"DoorHinge{z}", (x1 - .004, y + .034, z), (.012, .006, .09), brass, .001)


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
    COL["cur"] = "DecorB"; clock(); bookshelf(); piano(); guitar(); corkboard(); couch()
    COL["cur"] = "DecorL"; drums(); bed(); nightstands(); sports_wall(); coat_rack()
    COL["cur"] = "DecorR"; globe(); screen(); rack(); desk(); certificates(); beanbag(); waste_bin()
    COL["cur"] = "Shell"; pendant(); beams(); door()
