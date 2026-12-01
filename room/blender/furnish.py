"""Everything in the room besides the shell and the TV. exec'd by build_room.py with its globals.

Beach house, present day, with collected vintage pieces. Nothing here is interactive yet:
no object carries an object_id, so the web app cannot pick it.

Zones (Blender metres, the visitor stands at (0, -2) looking +Y):
  back wall   window | globe | TV with antennas, clock above | sideboard, radio, banners | server rack facing left
  left wall   palm tree in the corner | window | drums, guitar | piano, pin board | surfboard in the far corner
  right wall  projection screen | desk, BravOS computer | arcade in the far corner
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
FACE_S = (R90, 0, 0)                 # text/plates on the back wall, read from -Y
FACE_E = (R90, 0, R90)               # on the left wall, read from +X
FACE_W = (R90, 0, -R90)              # on the right wall, read from -X


# ---- back wall --------------------------------------------------------------------------
def clock():
    """The room clock above the TV. Face and case are baked; the hands are separate nodes."""
    c = Vector((0, ROOM_Y[1] - 0.03, 1.94)); wood, cream, ink = M("teak", '#7a4a2a', .4), M("clockface", '#f3ead6', .6), M("ink", '#1d1a17', .5)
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
    """Team colours and names in plain type. No logos."""
    y = ROOM_Y[1] - 0.02
    for x, name, sub, base, band, text in ((1.32, "BRAVES", "ATLANTA", '#13274f', '#b5182f', '#f4efe4'),
                                           (1.80, "JAZZ", "UTAH", '#2b1a55', '#e8a21c', '#f4efe4'),
                                           (2.28, "COUGARS", "BYU", '#0a2a5e', '#e9edf2', '#f4efe4')):
        w, h, z = .40, .80, 1.86
        pts = [(-w / 2, h / 2), (-w / 2, -h / 2 + .09), (0, -h / 2), (w / 2, -h / 2 + .09), (w / 2, h / 2)]
        plate("Banner" + name, pts, .008, M("felt" + name, base, .95), (x, y, z), FACE_S, .002)
        B("BannerBand" + name, (x, y - .007, z + .23), (w, .006, .05), M("band" + name, band, .95), 0)
        B("BannerBand2" + name, (x, y - .007, z - .14), (w, .006, .02), M("band" + name, band, .95), 0)
        words("BannerSub" + name, sub, .05, M("btext", text, .9), (x, y - .009, z + .13), FACE_S)
        words("BannerTxt" + name, name, .085 if len(name) < 7 else .068, M("btext", text, .9), (x, y - .009, z + .03), FACE_S)
        rod("BannerRod" + name, (x - w / 2 - .03, y - .01, z + h / 2), (x + w / 2 + .03, y - .01, z + h / 2), .010, M("teak", '#7a4a2a', .4))


def sideboard():
    walnut, brass, x, y = M("walnut", '#6a4128', .38), M("brass", '#b9975a', .3, 1.0), 1.80, ROOM_Y[1] - .26
    B("Sideboard", (x, y, .46), (1.40, .42, .46), walnut, .012)
    for k in (-1, 0, 1):
        B(f"SideDoor{k}", (x + k * .455, y - .214, .46), (.435, .016, .40), M("walnut2", '#7d5033', .4), .006)
        rod(f"SideKnob{k}", (x + k * .455 + .16, y - .222, .46), (x + k * .455 + .16, y - .245, .46), .013, brass)
    for sx in (-1, 1):
        for sy in (-1, 1): rod(f"SideLeg{sx}{sy}", (x + sx * .6, y + sy * .14, .24), (x + sx * .66, y + sy * .17, 0), .022, walnut, .012)
    top = .69
    # vintage tabletop radio
    rx = x - .34
    B("RadioBody", (rx, y, top + .15), (.46, .22, .30), M("walnut", '#6a4128', .38), .05)
    B("RadioFace", (rx - .08, y - .109, top + .15), (.24, .012, .22), M("grille", '#c9b48a', .95), .01)
    for k in range(7): rod(f"RadioSlat{k}", (rx - .19, y - .118, top + .07 + k * .027), (rx + .03, y - .118, top + .07 + k * .027), .0035, M("walnut2", '#7d5033', .4), seg=8)
    rod("RadioDial", (rx + .13, y - .108, top + .2), (rx + .13, y - .120, top + .2), .058, M("clockface", '#f3ead6', .6), seg=40)
    ring("RadioDialRing", (rx + .13, y - .120, top + .2), .058, .006, brass, (R90, 0, 0))
    for k in (-1, 1): rod(f"RadioKnob{k}", (rx + .13 + k * .04, y - .108, top + .085), (rx + .13 + k * .04, y - .135, top + .085), .018, M("bakelite", '#33241a', .3), seg=24)
    # records, a framed print, a small vase
    for i, c in enumerate(('#274b5a', '#b5583c', '#e3d4b0', '#3c6e63', '#8a3b3b', '#d9b36a')):
        B(f"Record{i}", (x + .20 + i * .014, y + .02, top + .155), (.009, .30, .31), M(f"rec{i}", c, .8), 0, (0, .06, 0))
    lathe("Vase", (x + .55, y, top), [(.0, 0), (.06, 0), (.085, .08), (.06, .17), (.032, .22), (.042, .25)], M("seaglass", '#8fb9b1', .25, coat=.5))
    for i in range(9):
        a = i * 2.4; rod(f"Reed{i}", (x + .55, y, top + .2), (x + .55 + .10 * math.cos(a), y + .06 * math.sin(a), top + .46 + .05 * (i % 3)), .003, M("reed", '#c8ad78', .9), seg=6)


def rack():
    """Server rack: data pipelines on top, application databases below. No drawers open yet."""
    had = set(col(COL["cur"]).objects)
    x, y, w, d, h = 3.24, 1.955, .62, .66, 1.96; steel, dark = M("racksteel", '#23282d', .45, .6), M("rackdark", '#14171a', .5)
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
    for i in range(4): unit(i, 1.80 - i * .145, .14, '#2f4a57')
    B("RackLabelTop", (x, front + .004, 1.245), (w - .07, .012, .06), M("brassplate", '#b9975a', .35, .9), .003)
    words("RackLabelTopT", "DATA PIPELINES", .032, M("ink", '#1d1a17', .5), (x, front - .004, 1.245), FACE_S, .0008)
    for i in range(6): unit(10 + i, 1.06 - i * .135, .13, '#3b3f45')
    B("RackLabelLow", (x, front + .004, .27), (w - .07, .012, .06), M("brassplate", '#b9975a', .35, .9), .003)
    words("RackLabelLowT", "PROJECT DATABASES", .032, M("ink", '#1d1a17', .5), (x, front - .004, .27), FACE_S, .0008)
    B("RackBase", (x, y - .02, .15), (w - .07, d - .05, .15), dark, .005)
    turn = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(-R90, 4, 'Z') @ Matrix.Translation((-x, -y, 0))
    for ob in col(COL["cur"]).objects:
        if ob not in had: ob.matrix_basis = turn @ ob.matrix_basis


# ---- left wall --------------------------------------------------------------------------
def guitar():
    x, y = -3.28, -.44; top, side, dark = M("spruce", '#d7a866', .3, coat=.6), M("mahog", '#6a3420', .35, coat=.5), M("ebony", '#241a15', .45)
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
    B("GuitarBridge", at3(0, -.11, .060), (.13, .024, .012), dark, .003, rot)
    B("GuitarNeck", at3(0, .42, .050), (.052, .40, .026), M("mahog", '#6a3420', .35), .006, rot)
    B("GuitarBoard", at3(0, .37, .066), (.050, .52, .008), dark, .002, rot)
    B("GuitarHead", at3(0, .68, .046), (.072, .16, .020), M("mahog", '#6a3420', .35), .006, rot)
    for k in range(6):
        X = -.019 + k * .0076; rod(f"GuitarString{k}", at3(X, -.11, .068), at3(X, .64, .073), .0009, M("chrome", '#d9dcdd', .15, 1.0), seg=6)
        rod(f"GuitarPeg{k}", at3((-1) ** k * .036, .63 + (k // 2) * .045, .046), at3((-1) ** k * .062, .63 + (k // 2) * .045, .046), .007, M("chrome", '#d9dcdd', .15, 1.0), seg=10)
    for s in (-1, 1): rod(f"GStand{s}", (x - .10, y, .52), (x + .18, y + s * .18, 0), .012, M("racksteel", '#23282d', .45, .6))
    rod("GStandBack", (x - .10, y, .52), (x - .22, y, 0), .012, M("racksteel", '#23282d', .45, .6))
    rod("GStandRest", (x + .05, y - .14, .24), (x + .05, y + .14, .24), .014, dark)


def piano():
    x, y, w = -3.60 + .31, -1.55, 1.46; black, ivory, wood = M("pianoblack", '#17120f', .18, coat=.8), M("ivory", '#f4efe2', .35), M("piano", '#4a2b1b', .24, coat=.7)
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
    B("PianoMusic", (x + .175, y, 1.02), (.02, .60, .26), wood, .006, (0, -.14, 0))
    for s in (-1, 1): B(f"Sheet{s}", (x + .192, y + s * .105, 1.03), (.003, .20, .25), M("paper", '#f6f1e4', .9), 0, (0, -.14, 0))
    bx = x + .82
    B("BenchTop", (bx, y, .50), (.36, .74, .07), M("leather", '#5b3622', .5), .018)
    for sx in (-1, 1):
        for sy in (-1, 1): rod(f"BenchLeg{sx}{sy}", (bx + sx * .14, y + sy * .31, .47), (bx + sx * .15, y + sy * .33, 0), .022, wood, .016)


def pinboard():
    x, y, z = -3.60, -1.55, 1.82; frame = M("teak", '#7a4a2a', .4)
    B("PinFrame", (x + .018, y, z), (.036, 1.24, .82), frame, .008); B("PinCork", (x + .034, y, z), (.012, 1.16, .74), M("cork", '#c69a66', .98), 0)
    notes = ((-.40, .18, '#f5d76e', .06), (-.18, .20, '#8fd0c7', -.05), (.06, .16, '#f2a38c', .04), (.32, .20, '#f5d76e', -.07), (-.36, -.08, '#f2a38c', -.04),
             (-.10, -.10, '#f7f2e6', .05), (.14, -.07, '#8fd0c7', .03), (.40, -.10, '#f7f2e6', -.05), (-.24, -.27, '#8fd0c7', .07), (.26, -.28, '#f5d76e', .02))
    for i, (dy, dz, c, a) in enumerate(notes):
        B(f"Note{i}", (x + .043, y + dy, z + dz), (.003, .14, .14), M("note" + c, c, .9), 0, (a, 0, 0))
        ball(f"Pin{i}", (x + .050, y + dy, z + dz + .055), .010, M("pin%d" % (i % 3), ('#b5182f', '#13274f', '#e8a21c')[i % 3], .3))


# ---- right wall -------------------------------------------------------------------------
def screen():
    x, y, w, h, z = 3.57, .56, 1.80, 1.02, 1.62
    rod("ScreenCase", (x - .03, y - w / 2 - .07, z + h / 2 + .10), (x - .03, y + w / 2 + .07, z + h / 2 + .10), .045, M("whitemetal", '#eceae4', .4), seg=28)
    B("ScreenBlack", (x, y, z), (.006, w, h + .16), M("screenblack", '#15171a', .9), 0)
    B("ScreenWhite", (x - .005, y, z), (.006, w - .08, h), M("screenwhite", '#f2f1ec', .85), 0)
    rod("ScreenBar", (x - .004, y - w / 2 - .02, z - h / 2 - .09), (x - .004, y + w / 2 + .02, z - h / 2 - .09), .015, M("screenblack", '#15171a', .9))


def arcade():
    x, y, w = 3.20, -2.62, .64; navy, trim, black = M("arcadenavy", '#14365a', .35, coat=.3), M("arcadetrim", '#e07a4b', .5), M("rackdark", '#14171a', .5)
    prof = [(.36, 0), (.36, 1.74), (-.14, 1.74), (-.18, 1.60), (-.06, 1.48), (.04, 1.02), (-.30, .92), (-.32, .80), (-.22, .70), (-.22, 0)]
    for s in (-1, 1):
        plate(f"ArcadeSide{s}", [(px, pz) for px, pz in prof], .03, navy, (x, y + s * w / 2, 0), (R90, 0, 0), .003)
    B("ArcadeBack", (x + .34, y, .87), (.03, w, 1.74), navy); B("ArcadeFront", (x - .20, y, .36), (.02, w - .02, .70), black)
    B("ArcadeTop", (x + .10, y, 1.73), (.50, w, .02), navy)
    B("ArcadeMarquee", (x - .145, y, 1.665), (.02, w - .05, .12), M("marquee", '#ffd9a0', .5, emit=2.2), .002, (0, .24, 0))
    words("ArcadeName", "ARCADE", .085, M("arcadenavy", '#14365a', .35), (x - .162, y, 1.668), (R90, 0, -R90), .001)
    B("ArcadeBezel", (x - .005, y, 1.25), (.02, w - .05, .48), black, .002, (0, .21, 0))
    B("ArcadeCRT", (x - .02, y, 1.25), (.012, .44, .34), M("crt", '#10324a', .12, coat=1.0, emit=.35), .01, (0, .21, 0))
    B("ArcadePanel", (x - .13, y, .965), (.36, w - .03, .02), M("arcadepanel", '#22262b', .45), .003, (0, -.28, 0))
    rod("Joystick", (x - .16, y + .16, .98), (x - .17, y + .16, 1.06), .008, M("chrome", '#d9dcdd', .15, 1.0)); ball("JoyBall", (x - .17, y + .16, 1.075), .024, M("pin0", '#b5182f', .3))
    for k in range(6): rod(f"ArcBtn{k}", (x - .13 - (k % 2) * .07, y - .02 - (k // 2) * .075, .965 - (k % 2) * .02), (x - .135 - (k % 2) * .07, y - .02 - (k // 2) * .075, .992 - (k % 2) * .02), .020, M("btn%d" % (k % 3), ('#e8a21c', '#1f9d8f', '#e07a4b')[k % 3], .3), seg=24)
    for k in (-1, 1): B(f"CoinSlot{k}", (x - .212, y + k * .09, .46), (.006, .11, .14), M("alu", '#aeb4b9', .3, 1.0), .003)


def desk():
    """BravOS: a present-day computer on a clean oak desk against the right wall."""
    x, y, w, d, top = 3.60 - .36, -1.24, 1.50, .68, .74; oak, steel, alu, black = M("deskoak", '#c79f6c', .4), M("racksteel", '#23282d', .45, .6), M("alu2", '#c9cdd0', .3, .9), M("glassblack", '#0c0e11', .12, coat=1.0)
    B("DeskTop", (x, y, top), (d, w, .04), oak, .006)
    for s in (-1, 1):
        for t in (-1, 1): rod(f"DeskLeg{s}{t}", (x + t * .27, y + s * .66, top - .02), (x + t * .30, y + s * .70, 0), .020, steel)
    B("DeskDrawer", (x + .05, y - .48, top - .09), (.50, .42, .13), oak, .006)
    mx = x + .16
    B("MonPanel", (mx, y, top + .36), (.028, .92, .42), alu, .010); B("MonGlass", (mx - .0155, y, top + .36), (.004, .90, .40), black, .001)
    B("MonGlow", (mx - .0185, y, top + .36), (.002, .88, .38), M("monitor", '#1a4d7a', .3, emit=.9), 0)
    words("MonText", "BravOS", .11, M("montext", '#e8f2fb', .5, emit=2.0), (mx - .021, y, top + .38), FACE_W, .0006)
    for n in ("MonText", "MonGlow", "MonGlass"): bpy.data.objects[n].visible_glossy = False      # no mirrored "BravOS" in the piano
    rod("MonNeck", (mx + .03, y, top + .02), (mx + .02, y, top + .26), .020, alu); B("MonFoot", (mx + .01, y, top + .027), (.20, .28, .012), alu, .004)
    B("Keyboard", (x - .14, y, top + .030), (.13, .42, .014), alu, .005); B("KeyCaps", (x - .14, y, top + .039), (.115, .405, .006), M("keycaps", '#f0f1f2', .6), .002)
    B("Mouse", (x - .14, y - .32, top + .034), (.105, .058, .026), M("keycaps", '#f0f1f2', .6), .012); B("DeskPad", (x - .14, y - .10, top + .0215), (.30, .86, .003), M("leather2", '#39454c', .7), .001)
    B("Tower", (x + .06, y + .55, top + .22), (.40, .17, .40), M("towerwhite", '#e9ebec', .4), .014); B("TowerGlass", (x + .06, y + .463, top + .22), (.34, .004, .34), black, .001)
    rod("DeskLampBase", (x + .20, y - .62, top + .02), (x + .20, y - .62, top + .035), .075, M("brass", '#b9975a', .3, 1.0), seg=36)
    rod("DeskLampArm", (x + .20, y - .62, top + .03), (x + .16, y - .60, top + .40), .008, M("brass", '#b9975a', .3, 1.0)); lathe("DeskLampShade", (x + .10, y - .58, top + .36), [(.10, 0), (.045, .09), (.02, .10), (.018, .10), (.043, .088), (.097, 0)], M("teal", '#1f6f78', .4))
    lathe("Mug", (x - .02, y + .33, top + .02), [(0, 0), (.038, 0), (.040, .09), (.036, .09), (.034, .008), (0, .008)], M("mug", '#e07a4b', .4))
    cx = x - .74; fabric = M("chairfabric", '#34505a', .85)
    B("ChairSeat", (cx, y, .48), (.48, .48, .08), fabric, .035); B("ChairBack", (cx - .25, y, .80), (.07, .46, .50), fabric, .030, (0, -.12, 0))
    rod("ChairPost", (cx, y, .44), (cx, y, .10), .028, M("chrome", '#d9dcdd', .15, 1.0))
    for k in range(5):
        a = 2 * math.pi * k / 5 + .3; e = Vector((cx + math.cos(a) * .28, y + math.sin(a) * .28, .06)); rod(f"ChairSpoke{k}", (cx, y, .10), e, .018, steel); ball(f"ChairWheel{k}", e - Vector((0, 0, .03)), .030, black)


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
    c, r = Vector((-1.46, 1.62, .78)), .345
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
    bm = bmesh.new(); uv = bm.loops.layers.uv.new("Map"); U, V = 384, 192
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
    ob.rotation_euler = (math.radians(12), 0, math.radians(-154))               # Americas toward the visitor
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
    pts = [Vector((x + .05 * math.sin(i / 14 * 2.4), y - .10 * (i / 14) ** 1.6, .34 + 1.22 * i / 14)) for i in range(15)]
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


def surfboard():
    """Leaning into the far-left corner, touching both walls."""
    n, L, W = 48, 1.98, .25; pts = []
    for s in (1, -1):
        for i in range(n + 1):
            t = i / n if s > 0 else 1 - i / n
            w = W * (math.sin(math.pi * t) ** .62) * (1.04 - .18 * t)
            if 0 < i < n or s > 0: pts.append((s * w, (t - .5) * L))
    th = .15; c = Vector((-1, -1, 0)).normalized(); up = (c * math.sin(th) + Vector((0, 0, math.cos(th)))).normalized()
    nor = (-c * math.cos(th) + Vector((0, 0, math.sin(th)))).normalized(); xa = up.cross(nor)
    centre = Vector((ROOM_X[0], ROOM_Y[0], 0)) - c * .40 + Vector((0, 0, L * math.cos(th) / 2 + .015))
    mat = Matrix((xa, up, nor)).transposed().to_4x4(); mat.translation = centre
    def place(ob): ob.matrix_basis = mat @ ob.matrix_basis
    place(plate("Surfboard", pts, .06, M("board", '#f1e7cf', .25, coat=.8), (0, 0, 0), (0, 0, 0), .02))
    for dx, colour, w in ((0, '#7a4a2a', .012), (-.07, '#1f6f78', .03), (.07, '#e07a4b', .03)):
        place(B("BoardStripe%g" % dx, (dx, 0, .0305), (w, 1.5 if dx else 1.8, .004), M("stripe" + colour, colour, .35), 0))


def drums():
    x, y = -2.62, .30; shell, chrome, skin, brass = M("drumshell", '#1f6f78', .25, .1, .8), M("chrome", '#d9dcdd', .15, 1.0), M("skin", '#efe9dc', .7), M("cymbal", '#c9a24f', .28, 1.0)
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
        lathe("Cymbal" + tag, c, [(0, .012 * flip), (r, -.020 * flip), (r, -.016 * flip), (.06, .004 * flip), (.04, .018 * flip), (0, .022 * flip)] if flip > 0 else [(0, -.022), (.04, -.018), (.06, -.004), (r, .016), (r, .020), (0, -.012)], brass, 56)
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
    b = o - f * .16 + side * .70; tripod("Hat", b, .25, .34, .9); pole("Hat", b, .99, .70); c = Vector((b.x, b.y, .84)); cymbal("HatLow", c, .18, -1); cymbal("HatTop", c + Z3 * .030, .18)
    rod("HatClutch", c + Z3 * .045, c + Z3 * .085, .012, chrome); p = Vector((b.x, b.y, 0)) - f * .20; B("HatPedal", (p.x, p.y, .045), (.095, .26, .012), chrome, .004, (math.radians(-9), 0, math.atan2(f.y, f.x) - R90))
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
    for yy in (-2.2, -.9, .4, 1.7): B(f"Beam{yy}", (0, yy, ROOM_H - .07), (ROOM_X[1] - ROOM_X[0], .14, .14), M("beam", '#d9c4a0', .7), .006)


def furnish():
    COL["cur"] = "DecorB"; clock(); banners(); sideboard(); rack()
    COL["cur"] = "DecorL"; globe(); palm_tree(); drums(); guitar(); piano(); pinboard(); surfboard()
    COL["cur"] = "DecorR"; screen(); arcade(); desk()
    COL["cur"] = "Shell"; pendant(); beams()
