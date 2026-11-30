"""Everything in the room besides the shell and the TV. exec'd by build_room.py with its globals.

Beach house, present day, with collected vintage pieces. Nothing here is interactive yet:
no object carries an object_id, so the web app cannot pick it.

Zones (Blender metres, the visitor stands at (0, -2) looking +Y):
  back wall   window | TV, clock above | sideboard, radio, banners above | surfboard | server rack
  left wall   palm and floor globe in the corner | window | drums, guitar | piano, pin board above
  right wall  projection screen (projector on a cart aims at it) | arcade | desk, BravOS computer
"""
TEX = os.path.join(HERE, "textures", "world.topo.bathy.200408.3x5400x2700.jpg")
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
    c = Vector((0, ROOM_Y[1] - 0.03, 1.78)); wood, cream, ink = M("teak", '#7a4a2a', .4), M("clockface", '#f3ead6', .6), M("ink", '#1d1a17', .5)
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


def surfboard():
    n, L, W = 48, 1.98, .25; pts = []
    for s in (1, -1):
        for i in range(n + 1):
            t = i / n if s > 0 else 1 - i / n
            w = W * (math.sin(math.pi * t) ** .62) * (1.04 - .18 * t)
            if 0 < i < n or s > 0: pts.append((s * w, (t - .5) * L))
    at, rot = (2.72, ROOM_Y[1] - .10, 1.02), (R90 - .05, 0, 0)
    plate("Surfboard", pts, .06, M("board", '#f1e7cf', .25, coat=.8), at, rot, .02)
    for dx, c, w in ((0, '#7a4a2a', .012), (-.07, '#1f6f78', .03), (.07, '#e07a4b', .03)):
        B("BoardStripe%g" % dx, (2.72 + dx, ROOM_Y[1] - .137, 1.02), (w, .004, 1.5 if dx else 1.8), M("stripe" + c, c, .35), 0, (-.05, 0, 0))


def rack():
    """Server rack: data pipelines on top, application databases below. No drawers open yet."""
    x, y, w, d, h = 3.22, 1.93, .62, .66, 1.96; steel, dark = M("racksteel", '#23282d', .45, .6), M("rackdark", '#14171a', .5)
    B("RackBack", (x, y + d / 2 - .015, h / 2), (w, .03, h), dark)
    for s in (-1, 1): B(f"RackSide{s}", (x + s * (w / 2 - .015), y, h / 2), (.03, d, h), steel, .006)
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


# ---- left wall --------------------------------------------------------------------------
def globe():
    """PolyBot's big floor globe: a 70 cm antique globe in a four-legged walnut stand."""
    c, r = Vector((-2.32, 1.42, .78)), .35
    m, nt, b = new_mat("F_GlobeMap")
    uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map = "Map"
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = bpy.data.images.load(TEX, check_existing=True)
    hsv = nt.nodes.new('ShaderNodeHueSaturation'); hsv.inputs['Saturation'].default_value = 1.05; hsv.inputs['Value'].default_value = 1.45
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MIX'; mix.inputs['Factor'].default_value = .20
    col_in = [i for i in mix.inputs if i.type == 'RGBA']; col_out = [o for o in mix.outputs if o.type == 'RGBA'][0]
    col_in[1].default_value = hexc('#e2c690')
    nt.links.new(uvn.outputs[0], tex.inputs[0]); nt.links.new(tex.outputs[0], hsv.inputs['Color'])
    nt.links.new(hsv.outputs[0], col_in[0]); nt.links.new(col_out, b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = .35
    bm = bmesh.new(); uv = bm.loops.layers.uv.new("Map"); U, V = 72, 36
    g = [[bm.verts.new((r * math.sin(math.pi * j / V) * math.cos(2 * math.pi * i / U), r * math.sin(math.pi * j / V) * math.sin(2 * math.pi * i / U), r * math.cos(math.pi * j / V))) for i in range(U + 1)] for j in range(V + 1)]
    for j in range(V):
        for i in range(U):
            q = ((j, i), (j + 1, i), (j + 1, i + 1), (j, i + 1))
            f = bm.faces.new([g[a][k] for a, k in q])
            for loop, (a, k) in zip(f.loops, q): loop[uv].uv = (k / U, 1 - a / V)
    ob = add("GlobeBall", bm, m, smooth=True, at=c)
    ob.rotation_euler = (math.radians(12), 0, math.radians(-141))         # Americas toward the visitor
    walnut, brass = M("walnut", '#6a4128', .38), M("brass", '#b9975a', .3, 1.0)
    ring("GlobeMeridian", c, r + .025, .011, brass, (R90, 0, math.radians(20)))
    ring("GlobeHorizon", c, r + .062, .032, walnut)
    ring("GlobeHorizonInlay", c + Vector((0, 0, .031)), r + .062, .006, brass)
    for k in range(4):
        a = math.pi / 4 + k * R90; d = Vector((math.cos(a), math.sin(a), 0))
        rod(f"GlobeLeg{k}", c + d * (r + .062) - Vector((0, 0, .01)), Vector((c.x, c.y, 0)) + d * (r + .02), .030, walnut, .018)
        rod(f"GlobeBrace{k}", (c.x, c.y, .20), Vector((c.x, c.y, .20)) + d * (r + .02), .014, walnut)
    ball("GlobeFinial", (c.x, c.y, .20), .04, brass)


def palm(x, y, s, tag, seed):
    lathe("Pot" + tag, (x, y, 0), [(0, 0), (.15 * s, 0), (.20 * s, .34 * s), (.185 * s, .36 * s), (.17 * s, .33 * s), (0, .33 * s)], M("basket" + tag, '#b98f5c', .95))
    leaf = M("palm", '#3f6b46', .55)
    rnd = __import__("random").Random(seed)
    for k in range(11):
        a, lean, L = k * 2.399 + rnd.random() * .3, .35 + .55 * rnd.random(), (.75 + .45 * rnd.random()) * s
        base = Vector((x, y, .33 * s)); pts = []
        for i in range(9):
            t = i / 8
            pts.append(base + Vector((math.cos(a) * lean * L * t ** 1.4, math.sin(a) * lean * L * t ** 1.4, L * (1.25 * t - .55 * t * t))))
        bm = bmesh.new(); side = Vector((-math.sin(a), math.cos(a), 0)); rows = []
        for i, p in enumerate(pts):
            w = .085 * s * math.sin(math.pi * min(1, .12 + i / 8 * .86)) if i > 1 else .008
            rows.append((bm.verts.new(p - side * w), bm.verts.new(p + Vector((0, 0, .012))), bm.verts.new(p + side * w)))
        for q, n in zip(rows, rows[1:]):
            for k2 in (0, 1): bm.faces.new((q[k2], q[k2 + 1], n[k2 + 1], n[k2]))
        lf = add(f"Leaf{tag}{k}", bm, leaf, smooth=True)
        sol = lf.modifiers.new("Solid", 'SOLIDIFY'); sol.thickness = .004


def drums():
    x, y = -2.62, .30; shell, chrome, skin, brass = M("drumshell", '#1f6f78', .25, .1, .8), M("chrome", '#d9dcdd', .15, 1.0), M("skin", '#efe9dc', .7), M("cymbal", '#c9a24f', .28, 1.0)
    rod("DrumRug", (x, y, 0), (x, y, .010), .88, M("drumrug", '#c9b892', .95), seg=72)
    def drum(tag, c, r, h, axis=(0, 0, 1)):
        ax = Vector(axis).normalized(); c = Vector(c)
        rod("Drum" + tag, c - ax * h / 2, c + ax * h / 2, r, shell, seg=48)
        for s in (-1, 1):
            rod(f"Skin{tag}{s}", c + ax * s * h / 2, c + ax * s * (h / 2 + .004), r * .97, skin, seg=48)
            ring(f"Hoop{tag}{s}", c + ax * s * h / 2, r + .004, .011, chrome, ax.to_track_quat('Z', 'Y').to_euler(), 48)
    f = Vector((.85, -.52, 0)).normalized()                     # the kit faces into the room
    side = Vector((-f.y, f.x, 0)); o = Vector((x, y, 0))
    drum("Kick", o + f * .30 + Vector((0, 0, .29)), .28, .40, f)
    drum("TomA", o + f * .24 + side * .17 + Vector((0, 0, .74)), .14, .20, (-f.x * .4, -f.y * .4, 1))
    drum("TomB", o + f * .24 - side * .17 + Vector((0, 0, .74)), .15, .21, (-f.x * .4, -f.y * .4, 1))
    drum("Snare", o - f * .22 + side * .34 + Vector((0, 0, .58)), .18, .14)
    drum("Floor", o - f * .20 - side * .44 + Vector((0, 0, .36)), .21, .38)
    for p in ((f * .24, .60), (-f * .22 + side * .34, .51)):
        rod("DrumStand%g" % p[1], o + p[0] + Vector((0, 0, p[1])), o + p[0], .014, chrome)
    for k, (off, z, r) in enumerate(((f * .12 + side * .56, 1.12, .23), (f * .10 - side * .58, 1.16, .26), (-f * .12 + side * .66, .84, .18))):
        c = o + off; rod(f"CymStand{k}", c, c + Vector((0, 0, z)), .010, chrome)
        lathe(f"Cymbal{k}", c + Vector((0, 0, z)), [(0, .012), (r, -.020), (r, -.016), (.06, .004), (.04, .018), (0, .022)], brass, 48)
    rod("Throne", o - f * .52 + Vector((0, 0, .46)), o - f * .52 + Vector((0, 0, .53)), .16, M("leather", '#5b3622', .5), seg=40)
    rod("ThronePost", o - f * .52, o - f * .52 + Vector((0, 0, .46)), .022, chrome)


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
    x, y, w, h, z = 3.57, .42, 1.80, 1.02, 1.62
    rod("ScreenCase", (x - .03, y - w / 2 - .07, z + h / 2 + .10), (x - .03, y + w / 2 + .07, z + h / 2 + .10), .045, M("whitemetal", '#eceae4', .4), seg=28)
    B("ScreenBlack", (x, y, z), (.006, w, h + .16), M("screenblack", '#15171a', .9), 0)
    B("ScreenWhite", (x - .005, y, z), (.006, w - .08, h), M("screenwhite", '#f2f1ec', .85), 0)
    rod("ScreenBar", (x - .004, y - w / 2 - .02, z - h / 2 - .09), (x - .004, y + w / 2 + .02, z - h / 2 - .09), .015, M("screenblack", '#15171a', .9))


def projector():
    """Tape projector on a rolling cart: a cartridge slot in the front, two reels on top."""
    x, y, steel, dark, brass = 2.10, .42, M("projgrey", '#8d8f86', .4, .4), M("rackdark", '#14171a', .5), M("brass", '#b9975a', .3, 1.0)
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
        for s in range(5):
            a = 2 * math.pi * s / 5; rod(f"ReelSpoke{k}{s}", c, c + Vector((math.cos(a) * .10, 0, math.sin(a) * .10)), .006, brass, seg=8)
        rod(f"ReelArm{k}", (c.x * .6 + (x - .04) * .4, c.y, .95), c, .012, steel)
    for k in range(3): B(f"CartTape{k}", (x - .10 + k * .02, y, .215 + k * .034), (.20, .12, .030), M("tape%d" % k, ('#33241a', '#1f6f78', '#6b1f24')[k], .4), .004)


def arcade():
    x, y, w = 3.22, -.98, .64; navy, trim, black = M("arcadenavy", '#14365a', .35, coat=.3), M("arcadetrim", '#e07a4b', .5), M("rackdark", '#14171a', .5)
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
    x, y, w, d, top = 3.60 - .36, -2.42, 1.50, .68, .74; oak, steel, alu, black = M("deskoak", '#c79f6c', .4), M("racksteel", '#23282d', .45, .6), M("alu2", '#c9cdd0', .3, .9), M("glassblack", '#0c0e11', .12, coat=1.0)
    B("DeskTop", (x, y, top), (d, w, .04), oak, .006)
    for s in (-1, 1):
        for t in (-1, 1): rod(f"DeskLeg{s}{t}", (x + t * .27, y + s * .66, top - .02), (x + t * .30, y + s * .70, 0), .020, steel)
    B("DeskDrawer", (x + .05, y - .48, top - .09), (.50, .42, .13), oak, .006)
    mx = x + .16
    B("MonPanel", (mx, y, top + .36), (.028, .92, .42), alu, .010); B("MonGlass", (mx - .0155, y, top + .36), (.004, .90, .40), black, .001)
    B("MonGlow", (mx - .0185, y, top + .36), (.002, .88, .38), M("monitor", '#1a4d7a', .3, emit=.9), 0)
    words("MonText", "BravOS", .11, M("montext", '#e8f2fb', .5, emit=2.0), (mx - .021, y, top + .38), FACE_W, .0006)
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


# ---- the rest of a beach house ----------------------------------------------------------------
def lounge():
    """A leather lounge chair, side table and lamp: somewhere to watch the TV and the sea from."""
    x, y, a = -1.28, 1.60, math.radians(160); tan, walnut, brass = M("tanleather", '#a0673f', .42), M("walnut", '#6a4128', .38), M("brass", '#b9975a', .3, 1.0)
    rz = Matrix.Rotation(a, 3, 'Z'); P = lambda X, Y, Z: Vector((x, y, 0)) + rz @ Vector((X, Y, Z))
    B("LoungeSeat", P(0, 0, .37), (.62, .62, .15), tan, .05, (math.radians(6), 0, a)); B("LoungeBack", P(0, -.33, .66), (.62, .14, .62), tan, .05, (math.radians(16), 0, a))
    for s in (-1, 1):
        B(f"LoungeArm{s}", P(s * .36, -.02, .55), (.07, .62, .04), walnut, .014, (0, 0, a))
        for t in (-1, 1): rod(f"LoungeLeg{s}{t}", P(s * .36, t * .24, .54), P(s * .38, t * .30, 0), .020, walnut, .013)
    tx, ty = -1.90, 2.02
    rod("SideTop", (tx, ty, .50), (tx, ty, .525), .20, walnut, seg=56)
    for k in range(3):
        b = 2 * math.pi * k / 3; rod(f"SideLegT{k}", (tx + math.cos(b) * .10, ty + math.sin(b) * .10, .50), (tx + math.cos(b) * .20, ty + math.sin(b) * .20, 0), .014, walnut, .010)
    for i, (c, w) in enumerate((('#274b5a', .20), ('#e3d4b0', .18), ('#b5583c', .16))): B(f"Book{i}", (tx, ty, .54 + i * .028), (w, w * .72, .026), M(f"book{i}", c, .7), .003, (0, 0, .25 * i))
    ball("Conch", (tx, ty, .645), .045, M("shell", '#f0d9c4', .4), (1.4, .9, .8))


def pendant():
    c = Vector((0, -.1, ROOM_H)); rod("PendantCord", c, c - Vector((0, 0, .42)), .006, M("ink", '#1d1a17', .5), seg=8)
    lathe("PendantShade", c - Vector((0, 0, .74)), [(.30, 0), (.27, .16), (.15, .27), (.05, .32), (.04, .32), (.14, .262), (.258, .155), (.288, 0)], M("rattan", '#c39a63', .9), 56)
    ball("PendantBulb", c - Vector((0, 0, .62)), .055, M("bulb", '#ffe6bd', .4, emit=1.2))


def floor_lamp():
    rod("LampBase", (2.75, -1.62, 0), (2.75, -1.62, .03), .14, M("teak", '#7a4a2a', .4), seg=48)
    rod("LampPost", (2.75, -1.62, .03), (2.75, -1.62, 1.42), .012, M("brass", '#b9975a', .3, 1.0))
    lathe("LampShade", (2.75, -1.62, 1.36), [(.21, 0), (.14, .28), (.136, .28), (.206, 0)], M("linen", '#f1e6cf', .9), 48)


def beams():
    for yy in (-2.2, -.9, .4, 1.7): B(f"Beam{yy}", (0, yy, ROOM_H - .07), (ROOM_X[1] - ROOM_X[0], .14, .14), M("beam", '#d9c4a0', .7), .006)


def furnish():
    COL["cur"] = "DecorB"; clock(); banners(); sideboard(); surfboard(); rack()
    COL["cur"] = "DecorL"; globe(); palm(-3.22, 1.90, 1.25, "A", 3); drums(); guitar(); piano(); pinboard(); lounge()
    COL["cur"] = "DecorR"; screen(); projector(); arcade(); desk(); floor_lamp(); palm(3.22, -3.02, 1.0, "B", 8)
    COL["cur"] = "Shell"; pendant(); beams()
