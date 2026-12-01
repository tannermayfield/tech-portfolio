"""The TV's hardware: knob, buttons, collars, bezels, dial rim and antennas. exec'd by
build_room.py with its globals.

These are seen and used close up, so they are not baked: they are exported with their real
materials and lit live in the browser (scene.js). They still cast their contact shadows into
the cabinet's bake. SessionTV's 2D skin keeps its own hardware from build_session_tv.py.
"""
HW = "TVHardware"


def hw_mat(name, colour, rough, metal=0.0, coat=0.0):
    return bpy.data.materials.get("HW_" + name) or mat_plain("HW_" + name, colour, rough, metal=metal, coat=coat)


def hw_add(name, me, mat, coll, sharp=32):
    ob = put(bpy.data.objects.new(name, me), coll)
    me.materials.append(mat)
    for p in me.polygons: p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(sharp))
    return ob


def turned(name, c, profile, mat, coll, seg=128, flutes=0, flute_depth=0.0):
    """A part turned on a lathe whose axis points at the viewer. profile: (radius px, depth y)
    from the back outward and round to the centre; rows marked with a third value are fluted."""
    me = bpy.data.meshes.new(name); bm = bmesh.new(); o = tv_point(*c, 0); rows = []
    for row in profile:
        r, y, cut = row[0], row[1], (row[2] if len(row) > 2 else 0)
        if r == 0: rows.append([bm.verts.new(o + Vector((0, y, 0)))]); continue
        ringv = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            rr = r - (cut * flute_depth * (0.5 - 0.5 * math.cos(flutes * a)) ** 0.6 if flutes and cut else 0)
            ringv.append(bm.verts.new(o + Vector((rr / 1000 * math.sin(a), y, rr / 1000 * math.cos(a)))))
        rows.append(ringv)
    for a, b in zip(rows, rows[1:]):
        for i in range(seg):
            k = (i + 1) % seg
            if len(a) > 1 and len(b) > 1: bm.faces.new((a[i], a[k], b[k], b[i]))
            elif len(a) > 1: bm.faces.new((a[i], a[k], b[0]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    if rows and len(rows[-1]) == 1 and me.polygons[-1].normal.y > 0: me.flip_normals()
    return hw_add(name, me, mat, coll)


def hw_rod(name, p0, p1, r0, r1, mat, coll, seg=28):
    p0, p1 = Vector(p0), Vector(p1); d = p1 - p0
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r0, radius2=r1, depth=d.length)
    bm.to_mesh(me); bm.free()
    ob = hw_add(name, me, mat, coll); ob.location = (p0 + p1) / 2; ob.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    return ob


def build_hardware():
    tv = col("TV")
    for ob in [o for o in tv.objects if o.name.startswith(("TV_Knob_", "TV_KnobCollar", "TV_Button_", "TV_ButtonCollar_"))]:
        bpy.data.objects.remove(ob, do_unlink=True)
    brass = hw_mat("Brass", '#c9a463', 0.24, 1.0); bakelite = hw_mat("Bakelite", '#2b1d15', 0.26, 0.0, 0.8)
    ivory = hw_mat("Ivory", '#f3ead2', 0.38, 0.0, 0.3); chrome = hw_mat("Chrome", '#e4e6e6', 0.13, 1.0)
    bpy.data.objects.remove(bpy.data.objects["TV_DialRim"], do_unlink=True)
    dial_rim(chrome)
    for name in ("TV_TimerBezel", "TV_SpeakerTrim", "TV_DialIndex"):      # trim that frames the live displays
        ob = bpy.data.objects[name]; tv.objects.unlink(ob); col(HW).objects.link(ob)
        ob.data.materials.clear()
        ob.data.materials.append(hw_mat("Red", '#b3261a', 0.35, 0.0, 0.5) if name == "TV_DialIndex" else brass)
    c = stv["KNOB_C"]
    turned("HW_KnobCollar", c, [(36.6, -.0205), (36.6, -.0234), (36.2, -.0243), (35.4, -.0249), (34.4, -.0252), (33.4, -.0250), (32.6, -.0244), (32.2, -.0235), (32.2, -.0190)], brass, HW)
    # the knob: a polished flange, a fluted grip, a chamfer, a brass inlay and a shallow domed top
    turned("CK_Body", c, [(30.6, -.0195), (31.0, -.0228), (31.0, -.0240), (30.6, -.0247), (29.6, -.0251), (28.6, -.0254), (28.2, -.0262),
                          (28.2, -.0268, 1), (27.8, -.0300, 1), (27.4, -.0340, 1), (27.0, -.0376, 1), (26.4, -.0388), (25.4, -.0396), (24.0, -.0400), (21.2, -.0400),
                          (20.8, -.0398), (19.2, -.0398), (18.8, -.0401), (15.5, -.0408), (11.0, -.0415), (5.5, -.0419), (0, -.0420)], bakelite, "CtlKnob", 288, 36, 1.15)
    turned("CK_Inlay", c, [(20.9, -.0394), (20.9, -.0402), (20.6, -.0406), (20.0, -.0408), (19.4, -.0406), (19.1, -.0402), (19.1, -.0394)], brass, "CtlKnob")
    ptr = stv["prism"]("CK_Pointer", stv["rrect"]((c[0] - 1.45, c[1] - 25.2, c[0] + 1.45, c[1] - 8.0), 1.40, seg=10), -.0426, .0040, ivory)
    for k in list(ptr.users_collection): k.objects.unlink(ptr)
    put(ptr, "CtlKnob"); ptr.location = TV_ORIGIN
    bev = ptr.modifiers.new("Bevel", 'BEVEL'); bev.width = .0005; bev.segments = 4; bev.limit_method = 'ANGLE'
    for p in ptr.data.polygons: p.use_smooth = True
    ptr.data.set_sharp_from_angle(angle=math.radians(60))
    for i, coll in enumerate(("CtlMenu", "CtlSettings")):
        b = stv["BTN_CS"][i]
        turned(f"HW_ButtonCollar{i}", b, [(15.6, -.0205), (15.6, -.0232), (15.2, -.0240), (14.4, -.0245), (13.6, -.0245), (12.9, -.0240), (12.5, -.0231), (12.5, -.0190)], brass, HW)
        turned(f"CB_Cap{i}", b, [(11.8, -.0185), (11.8, -.0258), (11.6, -.0266), (11.1, -.0273), (10.3, -.0278), (9.0, -.0281), (6.6, -.0285), (3.6, -.0288), (0, -.0289)], bakelite, coll)
    antennas(chrome, bakelite, brass)


def dial_rim(chrome):
    """A smooth round chrome frame about the dial window."""
    y, rad, n = stv["Y_FACE"] - .0004, .0015, 72
    arc = lambda r: [tv_point(DIAL_C[0] + r * math.sin(a), DIAL_C[1] - r * math.cos(a), y) for a in (math.radians(-DIAL["half"] + 2 * DIAL["half"] * i / n) for i in range(n + 1))]
    outer, inner = arc(DIAL["r_out"] + .3), arc(DIAL["r_in"] - .3)
    def tube(name, pts):
        me = bpy.data.meshes.new(name); bm = bmesh.new(); rows = []; Y = Vector((0, 1, 0))
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized(); s = t.cross(Y)
            rows.append([bm.verts.new(p + (s * math.cos(a) + Y * math.sin(a)) * rad) for a in (2 * math.pi * k / 16 for k in range(16))])
        for a, b in zip(rows, rows[1:]):
            for k in range(16): bm.faces.new((a[k], a[(k + 1) % 16], b[(k + 1) % 16], b[k]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); hw_add(name, me, chrome, HW, 80)
    tube("HW_RimOuter", outer); tube("HW_RimInner", inner)
    for k in (0, -1):
        tube(f"HW_RimSide{k}", [outer[k].lerp(inner[k], i / 4) for i in range(5)])
        for tag, p in (("o", outer[k]), ("i", inner[k])):
            bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=rad); me = bpy.data.meshes.new(f"HW_RimCorner{k}{tag}"); bm.to_mesh(me); bm.free()
            hw_add(me.name, me, chrome, HW, 80).location = p


def antennas(chrome, bakelite, brass):
    """Rabbit ears: a bakelite base on the cabinet, two telescoping rods on swivels."""
    top, y = TV_ORIGIN.z + (314 - 6) / 1000, TV_FRONT_Y + 0.20
    me = bpy.data.meshes.new("HW_AntBase"); bm = bmesh.new(); seg = 72; rows = []
    for r, z in ((.100, -.004), (.100, .006), (.096, .012), (.086, .020), (.070, .030), (.050, .039), (.030, .044), (.026, .047)):
        rows.append([bm.verts.new((r * 1.15 * math.cos(2 * math.pi * i / seg), r * .78 * math.sin(2 * math.pi * i / seg), z)) for i in range(seg)])
    for a, b in zip(rows, rows[1:]):
        for i in range(seg): bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    bm.faces.new(rows[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    hw_add("HW_AntBase", me, hw_mat("BakeliteMatt", "#241811", 0.55, 0.0, 0.12), HW).location = (0, y, top)
    hw_rod("HW_AntRing", (0, y, top + .044), (0, y, top + .052), .031, .028, brass, HW, 48)
    for s in (-1, 1):
        p0 = Vector((s * .014, y, top + .050)); d = Vector((s * .60, .05, .80)).normalized(); at = 0.0
        hw_rod(f"HW_AntSwivel{s}", p0 - d * .006, p0 + d * .030, .0105, .0085, brass, HW)
        for k, (length, r) in enumerate(((.20, .0052), (.19, .0041), (.18, .0030))):
            hw_rod(f"HW_AntRod{s}{k}", p0 + d * (at + .010), p0 + d * (at + length + .010), r, r, chrome, HW)
            if k: hw_rod(f"HW_AntJoint{s}{k}", p0 + d * (at + .004), p0 + d * (at + .016), r + .0022, r + .0016, chrome, HW)
            at += length
        tip = p0 + d * (at + .012)
        bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=18, radius=.0085)
        me = bpy.data.meshes.new(f"HW_AntTip{s}"); bm.to_mesh(me); bm.free(); hw_add(f"HW_AntTip{s}", me, chrome, HW).location = tip


def join_hardware():
    """One node per moving control, one for everything fixed. Materials and normals are kept."""
    for coll, node, pivot, extras in (("CtlKnob", "Ctl_Knob", stv["KNOB_C"], {"control": "knob-main"}), ("CtlMenu", "Ctl_Menu", stv["BTN_CS"][0], {"control": "menu"}),
                                      ("CtlSettings", "Ctl_Settings", stv["BTN_CS"][1], {"control": "settings"}), (HW, "TVHardware", (640, 314), {"hardware": True})):
        objs = [o for o in col(coll).objects if o.type == 'MESH']
        _realize(objs); _select(objs)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        ob = bpy.context.view_layer.objects.active; ob.name = ob.data.name = node
        for k, v in {**extras, "object_id": TV_ID}.items(): ob[k] = v
        for k in list(ob.users_collection): k.objects.unlink(ob)
        put(ob, "Export"); _set_origin(ob, tv_point(*pivot, stv["Y_FACE"]))
