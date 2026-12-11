"""Everything in the room besides the shell and the TV. exec'd by build_room.py with its globals.

Beach house, present day, with collected vintage pieces. Nothing here carries an object_id: the web app
picks the interactive spots (certificates, desk, rack, globe, About Me board, hoop) by boxes of its own.

Zones (Blender metres; the visitor stands in the middle of the room, (0, -0.55), and turns all the way round):
  back wall   piano (radio and a photo on it, About Me board above) and guitar on its stand, centred between the window wall and the TV |
              TV, clock above | two book shelves, a beanbag under them | server rack in the corner
  left wall   window, drums | bed between two nightstands
  front wall  three pennants over the bed (BYU, Braves, Jazz over the hoop), a baseball rack under the Braves (bat, glove, cap) | basketball hoop |
              door | waste bin | L-shaped desk round the corner, two monitors on a dual arm
  right wall  framed awards over the desk | globe on a tripod | projection screen, a backpack under it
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


def sweep(name, pts, r, mat, scale=(1, 1), seg=16):
    """A tube along a polyline (an arc, a rail); scale squashes its section across / along the curve's bend."""
    bm = bmesh.new(); rings = []
    for i, p_ in enumerate(pts):
        p_ = Vector(p_); t = (Vector(pts[min(i + 1, len(pts) - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
        n = t.orthogonal().normalized() if i == 0 else (n - n.dot(t) * t).normalized(); bnorm = t.cross(n)
        rings.append([bm.verts.new(p_ + r * (scale[0] * math.cos(2 * math.pi * k / seg) * n + scale[1] * math.sin(2 * math.pi * k / seg) * bnorm)) for k in range(seg)])
    for q, w in zip(rings, rings[1:]):
        for k in range(seg): bm.faces.new((q[k], q[(k + 1) % seg], w[(k + 1) % seg], w[k]))
    for q in (rings[0], rings[-1][::-1]): bm.faces.new(q[::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add(name, bm, mat, smooth=True)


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
PEN_BYU, PEN_BRAVES, PEN_JAZZ = (682, 1040, 660, 260), (1342, 1040, 660, 260), (682, 1300, 660, 260)    # make-art.mjs PENNANTS


# Each print keeps this many atlas pixels clear of its cell's edges: the cells touch, and texture filtering and the
# smaller mipmaps seen from across the room blend a thin strip of the next photograph into a frame's edge otherwise.
INSET = 12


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
        loop[uv].uv = ((x0 + INSET + u * (cw - 2 * INSET)) / 2048, 1 - (y0 + ch - INSET - v * (ch - 2 * INSET)) / 2048)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(m)
    ob = put(bpy.data.objects.new(name, me), "Art"); ob.matrix_basis = mat4
    return ob


def print_tri(name, cell, L, H, mat4):
    """A pennant's print: the cell's left edge is the hoist, its right-middle the tip. Local X along the pennant."""
    ob = print_(name, cell, L, H, mat4); me = ob.data
    bm = bmesh.new(); bm.from_mesh(me); uv = bm.loops.layers.uv["Map"]; x0, y0, cw, ch = cell
    for v in list(bm.verts):
        if v.co.x > 0 and v.co.y < 0: bm.verts.remove(v)                      # drop the bottom-right corner ...
    f = bm.faces.new([v for v in bm.verts])                                    # ... and close the triangle that's left
    for v in bm.verts:
        if v.co.x > 0: v.co.y = 0                                              # ... with the top-right corner pulled to the tip
    f.normal_update()
    if f.normal.z < 0: f.normal_flip()
    for loop in f.loops:
        u = .5 + loop.vert.co.x / L; w_ = .5 + loop.vert.co.y / H
        loop[uv].uv = ((x0 + INSET + u * (cw - 2 * INSET)) / 2048, 1 - (y0 + INSET + (1 - w_) * (ch - 2 * INSET)) / 2048)
    bm.to_mesh(me); bm.free()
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


def wall_shelves():
    """Two floating oak shelves where the bookshelf stood: books standing and stacked, a trailing pothos up top."""
    x, w, d, t = 1.62, .84, .22, .035; wall = ROOM_Y[1]
    wood = M("shelfoak", '#8f6544', .45)
    seed = [7]
    def rnd():                                                   # repeatable, so a re-run lays the same books
        seed[0] = (seed[0] * 1103515245 + 12345) % 2147483648; return seed[0] / 2147483648
    inks = ('#2f4a57', '#7a3b2e', '#c9a66b', '#3d5a40', '#8c6d4f', '#d8cdb8', '#1f3a4d', '#a2523a', '#5b6b73', '#e0b45a', '#6b4a63', '#2a2a2a', '#9fb4a8')
    front = wall - d + .012
    for i, z in enumerate((1.16, 1.58)):                                   # each board's top
        B(f"WallShelf{i}", (x, wall - d / 2, z - t / 2), (w, d, t), wood, .004)
        at, k = x - w / 2 + (.30 if i else .04), 0
        stop = x + w / 2 - (.04 if i else .27)                             # the pothos has the top shelf's left end, a stack the lower's right
        while True:
            th, hh, dd, ink = .022 + rnd() * .028, .19 + rnd() * .09, .15 + rnd() * .05, inks[int(rnd() * len(inks))]
            if at + th > stop: break
            B(f"WBook{i}_{k}", (at + th / 2, front + dd / 2, z + hh / 2), (th, dd, hh), M("book" + ink, ink, .7), .0015)
            at += th + .0015; k += 1
        if i == 0:
            zz = z
            for j in range(4):
                tw, tt, ink = .21 - j * .016, .028 + rnd() * .012, inks[(j * 5 + 2) % len(inks)]
                B(f"WBookFlat{j}", (x + w / 2 - .14 + (rnd() - .5) * .014, front + .09, zz + tt / 2), (tw, .16, tt), M("book" + ink, ink, .7), .0015, (0, 0, (rnd() - .5) * .12))
                zz += tt + .001
            ball("WShelfShell", (x + w / 2 - .13, front + .08, zz + .02), .045, M("shell", '#efe2cf', .45), (1.25, 1.0, .55), (0, 0, .5))
    # the pothos: a white pot on the top shelf, vines trailing over the edge
    px, py, pz = x - w / 2 + .13, front + .095, 1.58
    # the pot is a real pot: a wall, a rim, and soil a little below the rim, so nothing grows through its sides
    lathe("PothosPot", (px, py, pz), [(0, 0), (.055, 0), (.068, .11), (.074, .114), (.074, .122), (.066, .122), (.060, .104), (0, .104)], M("potwhite", '#ece8df', .55), 40)
    rod("PothosSoil", (px, py, pz + .100), (px, py, pz + .106), .060, M("soil", '#3b2a1e', .95), seg=32)
    leaf, leaf2, vine = M("pothos", '#4f8a4a', .55), M("pothos2", '#7fae5c', .55), M("vine", '#5c7a3a', .6)
    heart = [(0, -.5), (.32, -.28), (.5, .05), (.4, .34), (.16, .46), (0, .36), (-.16, .46), (-.4, .34), (-.5, .05), (-.32, -.28)]
    def leaf_(name, at, size, mat, toward, tilt=.5):
        """A heart-shaped leaf on a short stalk: it grows out along `toward` (in plan) from its stalk and tips its
        point down a little, as pothos leaves do."""
        heading = math.atan2(toward[1], toward[0]) + R90                  # the leaf's tip (local -Y) points away from the stalk
        ob = plate(name, [(u * size, v * size) for u, v in heart], .0022, mat, at, (0, 0, 0), 0)
        ob.rotation_euler = (Matrix.Rotation(heading, 3, 'Z') @ Matrix.Rotation(tilt, 3, 'X')).to_euler()
        return ob
    pot_top = Vector((px, py, pz + .106))
    for j in range(16):                                                    # a mound of leaves on short stems, rising out of the soil
        a = j * 2.4; r = .008 + .0032 * j; lift = .045 + .040 * (1 - j / 16)
        base = pot_top + Vector((r * math.cos(a) * .6, r * math.sin(a) * .6, 0))
        tip = pot_top + Vector((r * math.cos(a) * 1.6, r * math.sin(a) * 1.3, lift))
        rod(f"PothosStem{j}", base, tip, .0022, vine, seg=6)
        leaf_(f"PothosTop{j}", tip + Vector((.018 * math.cos(a), .018 * math.sin(a), .004)), .050 + .006 * math.sin(j), leaf if j % 3 else leaf2, (math.cos(a), math.sin(a)), .35 + .25 * (j / 16))
    for v, (dx, length, sway) in enumerate(((-.04, .45, .05), (.02, .64, -.04), (.05, .30, .06), (-.08, .52, .03))):
        # out of the soil, up and over the pot's front rim, across the shelf and over its edge, then down
        edge_y = wall - d - .010
        path = [pot_top + Vector((dx * .4, -.020, 0)), pot_top + Vector((dx * .7, -.060, .030)), Vector((px + dx * .9, py - .086, pz + .126)),
                Vector((px + dx, py - .100, pz + .100)), Vector((px + dx, edge_y + .004, pz + .030)), Vector((px + dx, edge_y - .006, pz - .010))]
        for k in range(len(path) - 1): rod(f"PothosRunner{v}_{k}", path[k], path[k + 1], .0026, vine, seg=6)
        p = path[-1]; n = int(length / .045)
        for k in range(n):
            q = p + Vector((sway * math.sin(k * .7), -.01 * math.sin(k * .5) - .003, -.045))
            rod(f"PothosVine{v}_{k}", p, q, .0026, vine, seg=6)
            side = 1 if k % 2 else -1
            stalk = q + Vector((side * .016, -.010, 0))
            rod(f"PothosStalk{v}_{k}", q, stalk, .0016, vine, seg=5)
            leaf_(f"PothosLeaf{v}_{k}", stalk + Vector((side * .016, -.012, -.006)), .046 - .014 * k / n, leaf2 if (k + v) % 3 == 0 else leaf, (side * .7, -1), 1.15)
            p = q


def radio(rx, y, top, turn=0.0):
    """A cathedral-style tabletop radio on the piano's lid, turned toward the middle of the room: an arched walnut
    cabinet, cloth grille behind wooden frets, a dial with a brass bezel, knurled bakelite knobs."""
    def build():
        walnut, burl, dark = M("radiowalnut", '#6a4128', .38, coat=.3), M("radioburl", '#8a5634', .35, coat=.4), M("bakelite", '#33241a', .3)
        brass, cloth, cream, ink = M("brass", '#b9975a', .3, 1.0), M("grille", '#c9b48a', .95), M("dialface", '#f1e2bc', .5), M("ink", '#1d1a17', .5)
        def arch(w, h0, h1, n=20):                                              # straight sides to h0, then an arch up to h1
            return [(-w / 2, 0), (w / 2, 0)] + [(w / 2 * math.cos(math.pi * k / n), h0 + (h1 - h0) * math.sin(math.pi * k / n)) for k in range(n + 1)]
        up = (R90, 0, 0)                                                         # outline in XZ, depth along Y
        plate("RadioCabinet", arch(.42, .19, .31), .21, walnut, (0, .105, .012), up, .014)
        B("RadioPlinth", (0, .105, .012), (.44, .225, .024), dark, .006)
        plate("RadioFront", arch(.36, .17, .27), .006, burl, (0, -.0025, .034), up, .003)
        plate("RadioGrilleRim", arch(.25, .08, .16), .010, walnut, (0, -.010, .130), up, .003)
        plate("RadioCloth", arch(.22, .07, .14), .004, cloth, (0, -.010, .140), up, .001)
        for k in range(-2, 3):                                                   # the frets follow the arch
            xk = k * .04; top_ = .140 + .07 + .07 * math.sqrt(max(0., 1 - (xk / .11) ** 2)) - .006
            B(f"RadioFret{k}", (xk, -.0135, (.142 + top_) / 2), (.010, .007, top_ - .142), walnut, .002)
        B("RadioFretBar", (0, -.0135, .200), (.21, .007, .010), walnut, .002)
        # the dial: a cream face with ticks and numbers under a brass bezel, a red needle
        dc = Vector((0, -.0055, .074))
        rod("RadioDial", dc, dc + Vector((0, -.004, 0)), .043, cream, seg=48)
        ring("RadioBezel", dc + Vector((0, -.005, 0)), .045, .0045, brass, up, 56)
        for k in range(13):
            a = math.pi * (.15 + .7 * k / 12); dd = Vector((-math.cos(a), 0, math.sin(a)))
            rod(f"RadioTick{k}", dc + dd * (.030 if k % 3 else .025) + Vector((0, -.0045, 0)), dc + dd * .039 + Vector((0, -.0045, 0)), .0011 if k % 3 else .0017, ink, seg=5)
        for k, label in enumerate(("55", "70", "100", "130", "160")):
            a = math.pi * (.15 + .7 * k / 4); dd = Vector((-math.cos(a), 0, math.sin(a)))
            words(f"RadioNum{k}", label, .0075, ink, dc + dd * .018 + Vector((0, -.0046, 0)), FACE_S, .0003)
        rod("RadioNeedle", dc + Vector((0, -.0052, -.004)), dc + Vector((.016, -.0052, .034)), .0009, M("needle", '#b5182f', .4), seg=5)
        rod("RadioHub", dc + Vector((0, -.004, 0)), dc + Vector((0, -.008, 0)), .006, brass, seg=20)
        for s_, xk in ((-1, -.128), (1, .128)):                                   # knurled knobs with brass caps
            kc = Vector((xk, -.0055, .070))
            lathe(f"RadioKnob{s_}", kc, [(0, 0), (.021, 0), (.021, .018), (.017, .026), (0, .026)], dark, 28).rotation_euler = (R90, 0, 0)
            for r_ in range(16):
                a = 2 * math.pi * r_ / 16
                B(f"RadioKnurl{s_}_{r_}", kc + Vector((.0212 * math.cos(a), -.009, .0212 * math.sin(a))), (.003, .018, .003), dark, 0, (0, -a, 0))
            rod(f"RadioKnobCap{s_}", kc + Vector((0, -.0255, 0)), kc + Vector((0, -.0275, 0)), .011, brass, seg=24)
        B("RadioBadge", (0, -.0085, .013), (.06, .003, .011), brass, .001)
        for sx in (-1, 1):
            for sy in (-1, 1): ball(f"RadioFoot{sx}{sy}", (sx * .19, .105 + sy * .085, .006), .012, dark, (1, 1, .55))
    # built with its face on y = 0 and its back at +.21; centred on (rx, y)
    placed(Matrix.Translation((rx, y, top)) @ Matrix.Rotation(turn, 4, 'Z') @ Matrix.Translation((0, -.105, 0)), build)


def rack():
    """Server rack: data pipelines on top, application databases below, each title above its drawers."""
    x, y, w, d, h = 3.27, ROOM_Y[1] - .34, .62, .62, 1.96; steel, dark = M("racksteel", '#23282d', .45, .6), M("rackdark", '#14171a', .5)
    def build():
        B("RackBack", (x, y + d / 2 - .016, h / 2), (w - .062, .03, h - .124), dark)
        for s in (-1, 1): B(f"RackSide{s}", (x + s * (w / 2 - .015), y, h / 2), (.03, d, h - .122), steel, .003)
        for z in (.03, h - .03): B(f"RackCap{z}", (x, y, z), (w, d, .06), steel, .008)
        front = y - d / 2
        def unit(i, z, hh, tint, label=None):
            B(f"RackUnit{i}", (x, y - .02, z), (w - .07, d - .05, hh - .012), M("unit" + tint, tint, .4, .5), .005)
            for s in (-1, 1): rod(f"RackHandle{i}{s}", (x + s * .23, front - .022, z - hh * .25), (x + s * .23, front - .022, z + hh * .25), .006, M("alu", '#aeb4b9', .3, 1.0), seg=10)
            if label:                                    # a project's drawer: a card where the vents would be (its name is drawn live, room/src/labels.js)
                B(f"RackCard{i}", (x - .025, front + .0035, z), (.25, .005, .058), M("rackcard", '#efe7d4', .7), .001)
            else:
                for k in range(9): B(f"RackVent{i}{k}", (x - .10 + k * .022, front + .003, z), (.009, .006, hh * .42), dark, 0)
            for k, c in enumerate(('#38d39f', '#38d39f', '#f2b84b')):
                rod(f"RackLed{i}{k}", (x + .13 + k * .022, front + .004, z), (x + .13 + k * .022, front - .004, z), .005, M("led" + c, c, .4, emit=6.0), seg=10)
        def title(tag, text, z):
            B("RackLabel" + tag, (x, front + .004, z), (w - .07, .012, .06), M("brassplate", '#b9975a', .35, .9), .003)      # its words: labels.js
        title("Top", "DATA PIPELINES", 1.855)
        pipelines, databases = ("AIRLINE PIPELINE",), ("SESSIONTV", "BRAVOS", "POLYBOT")     # one drawer each; more to come
        for i in range(4): unit(i, 1.745 - i * .145, .14, '#2f4a57', pipelines[i] if i < len(pipelines) else None)
        title("Low", "PROJECT DATABASES", 1.195)
        for i in range(6): unit(10 + i, 1.09 - i * .135, .13, '#3b3f45', databases[i] if i < len(databases) else None)
        B("RackBase", (x, y - .02, .205), (w - .07, d - .05, .27), dark, .005)
    placed(spot(x, y, 0, -R90, (x, y)), build)


# ---- left wall --------------------------------------------------------------------------
GUITAR_LEAN = math.radians(13)                       # how far the guitar leans back into its stand


def guitar_body_outline(n=90):
    """A dreadnought's outline, bottom at y 0, neck joint at y .505: a wide lower bout, a soft waist, a narrower
    upper bout. Half-widths from two ellipses blended smoothly, so the waist is a curve, not a corner."""
    def ell(y, c, b, a): return a * math.sqrt(max(0., 1 - ((y - c) / b) ** 2))
    def half(y): return (ell(y, .170, .170, .200) ** 5 + ell(y, .385, .120, .146) ** 5) ** .2 * (1 - .05 * math.exp(-((y - .29) / .05) ** 2))
    ys = [.505 * (1 - math.cos(math.pi * k / n)) / 2 for k in range(n + 1)]
    return [(half(y), y) for y in ys] + [(-half(y), y) for y in reversed(ys[1:-1])]


def guitar(gx, gy, turn):
    """An acoustic dreadnought in a folding A-frame stand: spruce top with a herringbone rosette, tortoiseshell
    pickguard, rosewood bridge and pins, a mahogany neck with a heel, an angled-back headstock with six tuners.
    The guitar leans back GUITAR_LEAN into the stand's padded neck yoke; its body sits in the two padded cradle arms."""
    spruce, mahog, rose = M("spruce", '#d9a868', .32, coat=.6), M("mahog", '#6a3420', .35, coat=.5), M("rosewood", '#2a1a14', .45)
    cream, tort, chrome, bone = M("binding", '#efe4cc', .4, coat=.4), M("tortoise", '#4a2514', .35, coat=.5), M("chrome", '#d9dcdd', .15, 1.0), M("bone", '#efe6d0', .5)
    steel, pad = M("standblack", '#1c1e21', .45, .5), M("standfoam", '#2c2c2c', .9)
    out = guitar_body_outline(); D = .105                                       # body depth
    def build_guitar():
        # in the guitar's own frame: x across, y up the neck, z out of the top (toward the visitor)
        plate("GuitarSides", out, D, mahog, (0, 0, -D / 2), (0, 0, 0), .006)
        plate("GuitarTop", out, .004, spruce, (0, 0, .002), (0, 0, 0), .0015)
        sweep("GuitarBinding", [(x_ * 1.004, y_, .0005) for x_, y_ in out + out[:1]], .0042, cream, seg=8)
        sweep("GuitarBackBinding", [(x_ * 1.004, y_, -D + .0005) for x_, y_ in out + out[:1]], .0042, cream, seg=8)
        rod("GuitarHole", (0, .335, .0035), (0, .335, .0050), .048, M("soundhole", '#0f0b09', .9), seg=48)
        for k, (rr, mat) in enumerate(((.054, cream), (.058, M("walnut2", '#7d5033', .4)), (.062, cream))): ring(f"GuitarRosette{k}", (0, .335, .0045), rr, .0016, mat, (0, 0, 0), 64)
        # the pickguard: a teardrop beside the soundhole on the treble side, its inner edge following the rosette
        tear = [(.098 + .052 * math.cos(a), .262 + .072 * math.sin(a)) for a in (math.radians(-100 + 200 * k / 20) for k in range(21))]
        hug = [(.066 * math.cos(a), .335 + .066 * math.sin(a)) for a in (math.radians(75 - 115 * k / 12) for k in range(13))]
        plate("GuitarGuard", tear + hug, .0012, tort, (0, 0, .0045), (0, 0, 0), .0004)
        plate("GuitarBridge", [(-.080, -.011), (-.090, 0), (-.080, .011), (-.035, .016), (.035, .016), (.080, .011), (.090, 0), (.080, -.011), (.035, -.014), (-.035, -.014)], .009, rose, (0, .110, .008), (0, 0, 0), .002)
        B("GuitarSaddle", (0, .114, .0145), (.072, .0035, .006), bone, .0008, (0, 0, math.radians(-3)))
        for k in range(6): ball(f"GuitarPin{k}", (-.032 + k * .0128, .101, .0128), .0038, bone)
        # neck: heel into the body, the shaft, the fingerboard with frets and dots, then the headstock angled back
        B("GuitarHeel", (0, .515, -.040), (.060, .036, .070), mahog, .012)
        plate("GuitarNeck", [(-.0275, .505), (.0275, .505), (.0222, .885), (-.0222, .885)], .022, mahog, (0, 0, -.009), (0, 0, 0), .006)
        plate("GuitarBoard", [(-.0272, .390), (.0272, .390), (.0222, .885), (-.0222, .885)], .006, rose, (0, 0, .0045), (0, 0, 0), .0012)
        B("GuitarNut", (0, .8865, .0080), (.0450, .0040, .0090), bone, .0008)
        scale = .645                                                             # nut to saddle
        frets = [.887 - scale * (1 - 2 ** (-k / 12)) for k in range(1, 21)]
        for k, f_ in enumerate(frets):
            if f_ < .392: break
            w_ = .0222 + (.0272 - .0222) * (.885 - f_) / .495
            B(f"GuitarFret{k}", (0, f_, .0079), (2 * w_, .0018, .0016), chrome, 0)
        for k in (3, 5, 7, 9, 12, 15):
            mid = (frets[k - 2] + frets[k - 1]) / 2
            for dx in ((-.007, .007) if k == 12 else (0,)): rod(f"GuitarDot{k}{dx}", (dx, mid, .0075), (dx, mid, .0078), .0028, cream, seg=14)
        head = Matrix.Translation((0, .889, .004)) @ Matrix.Rotation(math.radians(-14), 4, 'X')
        def head_(name, ob): ob.matrix_basis = head @ ob.matrix_basis
        hp = [(-.026, 0), (.026, 0), (.038, .060), (.040, .150), (.030, .178), (0, .170), (-.030, .178), (-.040, .150), (-.038, .060)]
        head_("GuitarHead", plate("GuitarHead", hp, .016, mahog, (0, 0, -.006), (0, 0, 0), .003))
        head_("GuitarHeadPlate", plate("GuitarHeadPlate", [(x_ * .97, y_ * .985 + .002) for x_, y_ in hp], .0012, rose, (0, 0, .0025), (0, 0, 0), .0004))
        for k in range(6):                                   # low E, A, D up the left side; high E, B, G up the right
            s, row = (-1, k) if k < 3 else (1, 5 - k); X = -.0185 + k * .0074; py_ = .045 + row * .042
            post = head @ Vector((s * .024, py_, .002))
            rod(f"GuitarString{k}", (X * 1.22, .114, .0175), (X, .8885, .0126), .0006 + .0003 * (k < 3), chrome, seg=6)
            rod(f"GuitarHeadString{k}", (X, .8885, .0126), post + head.to_3x3() @ Vector((0, 0, .008)), .0006 + .0003 * (k < 3), chrome, seg=6)
            rod(f"GuitarPost{k}", post, post + head.to_3x3() @ Vector((0, 0, .013)), .0035, chrome, seg=12)
            rod(f"GuitarShaft{k}", head @ Vector((s * .040, py_, -.006)), head @ Vector((s * .058, py_, -.006)), .0028, chrome, seg=10)
            gear = head @ Vector((s * .036, py_, -.018))
            B(f"GuitarGear{k}", gear, (.016, .024, .012), chrome, .003, head.to_euler())
            ob = ball(f"GuitarButton{k}", head @ Vector((s * .066, py_, -.006)), .011, M("tunerbutton", '#eae2cf', .35), (1, .55, .9)); ob.rotation_euler = head.to_euler()
        ball("GuitarStrapPin", (0, -.004, -D / 2), .0055, chrome)
    def build_stand():
        # in the stand's frame: the guitar faces -y; the post rises behind it to a yoke under the neck
        lean = GUITAR_LEAN; neck_y, neck_z = -.085 + .70 * math.sin(lean) + .026, .095 + .70 * math.cos(lean)
        base_y = .24
        rod("GStandPost", (0, base_y, .030), (0, neck_y + .020, neck_z - .045), .011, steel, seg=16)
        for s_ in (-1, 1):
            rod(f"GStandFront{s_}", (0, base_y - .02, .17), (s_ * .19, -.17, .012), .010, steel, seg=14)
            ball(f"GStandFrontFoot{s_}", (s_ * .19, -.17, .012), .016, pad, (1.4, 1.4, .8))
            rod(f"GStandArm{s_}", (s_ * .058, -.035, .135), (s_ * .118, -.085, .075), .0085, steel, seg=12)
            rod(f"GStandArmPad{s_}", (s_ * .118, -.085, .075), (s_ * .124, -.090, .118), .016, pad, seg=16)
            rod(f"GStandYoke{s_}", (s_ * .030, neck_y + .020, neck_z - .045), (s_ * .036, neck_y + .004, neck_z + .020), .007, steel, seg=12)
            rod(f"GStandYokePad{s_}", (s_ * .034, neck_y + .010, neck_z - .012), (s_ * .036, neck_y + .002, neck_z + .024), .012, pad, seg=14)
        rod("GStandCross", (-.06, -.035, .135), (.06, -.035, .135), .0085, steel, seg=12)
        rod("GStandCrossLink", (0, -.035, .135), (0, base_y - .02, .17), .0085, steel, seg=12)
        rod("GStandYokeBar", (-.034, neck_y + .022, neck_z - .045), (.034, neck_y + .022, neck_z - .045), .007, steel, seg=12)
        rod("GStandRear", (0, base_y - .01, .20), (0, base_y + .25, .012), .010, steel, seg=14)
        ball("GStandRearFoot", (0, base_y + .25, .012), .016, pad, (1.4, 1.4, .8))
        rod("GStandHinge", (-.016, base_y - .015, .185), (.016, base_y - .015, .185), .016, steel, seg=16)
    at = spot(gx, gy, 0, turn)
    placed(at, build_stand)
    # the body's foot rests on the cradle pads, .095 up, the whole guitar leaning back into the yoke
    placed(at @ Matrix.Translation((0, -.085, .095)) @ Matrix.Rotation(R90 - GUITAR_LEAN, 4, 'X'), build_guitar)


# The piano and the guitar stand together, centred between the window wall and the TV: the same gap of floor
# each side (GROUP_GAP) between the left wall, the piano, the guitar and the TV cabinet's side.
PIANO_W, GUITAR_W, GROUP_GAP, TV_LEFT = 1.46, .53, .14, -.64
_side = (TV_LEFT - ROOM_X[0] - PIANO_W - GROUP_GAP - GUITAR_W) / 2
PIANO_X = ROOM_X[0] + _side + PIANO_W / 2                      # the upright's centre
GUITAR_X = PIANO_X + PIANO_W / 2 + GROUP_GAP + GUITAR_W / 2


def piano():
    # a satin finish: it shouldn't mirror the room
    x, y, w = -3.60 + .31, -1.55, 1.46; black, ivory, wood = M("pianoblackmatt", '#17120f', .45, coat=.10), M("ivory", '#f4efe2', .35), M("pianomatt", '#4a2b1b', .60)
    brass = M("brass", '#b9975a', .3, 1.0)
    def build():
        B("PianoBody", (x - .06, y, .60), (.44, w, 1.20), wood, .012)
        B("PianoLid", (x - .04, y, 1.215), (.50, w + .04, .03), wood, .008)
        B("PianoKeybed", (x + .26, y, .67), (.30, w - .01, .07), wood, .008)      # a hair inside the cheeks: shared faces flicker
        for s in (-1, 1):
            B(f"PianoCheek{s}", (x + .26, y + s * (w / 2 - .03), .735), (.30, .07, .10), wood, .012)       # 5 mm proud of the body's sides
            rod(f"PianoLeg{s}", (x + .36, y + s * (w / 2 - .08), .64), (x + .36, y + s * (w / 2 - .08), 0), .036, wood, .026)
            B(f"PianoToe{s}", (x + .12, y + s * (w / 2 - .035), .06), (.52, .08, .12), wood, .01)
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
        bx = x + .40                                   # the seat under the keys, its legs clear of the piano
        B("BenchTop", (bx, y, .50), (.36, .74, .07), M("leather", '#5b3622', .5), .018)
        for sx in (-1, 1):
            for sy in (-1, 1): rod(f"BenchLeg{sx}{sy}", (bx + sx * .14, y + sy * .31, .47), (bx + sx * .15, y + sy * .33, 0), .022, wood, .016)
    placed(spot(PIANO_X, ROOM_Y[1] - .31, 0, -R90, (x, y)), build)         # against the back wall, left of the TV
    radio(PIANO_X + .44, ROOM_Y[1] - .23, 1.23, math.radians(30))         # on the lid, at its right end, turned toward the room
    # Tanner and his wife, at the lid's left end, turned a little toward the visitor's right (the About Me close-up)
    table_frame("PianoPhoto", PHOTO_DESK_LEFT, .192, .256, PIANO_X - .47, ROOM_Y[1] - .25, 1.23, -68, colour='#17191c')


def corkboard():
    """The pin board above the piano, to become an About Me board."""
    # as big as the wall allows: wider than the piano, from just over the radio to just under the ceiling
    x, y, z, W, H = PIANO_X, ROOM_Y[1], 2.19, 1.80, 1.10; teak, ink = M("teak", '#7a4a2a', .4), M("ink", '#1d1a17', .5)
    B("PinFrame", (x, y - .018, z), (W, .036, H), teak, .008); B("PinCork", (x, y - .034, z), (W - .09, .012, H - .09), M("cork", '#c69a66', .98), 0)
    B("PinHeader", (x, y - .0415, z + .385), (.58, .003, .13), M("note#f7f2e6", '#f7f2e6', .9), 0)
    words("PinHeaderT", "ABOUT ME", .072, ink, (x, y - .0435, z + .381), FACE_S, .0006)
    for s in (-1, 1): ball(f"PinHead{s}", (x + s * .25, y - .049, z + .425), .011, M("pin0", '#b5182f', .3))
    notes = ((-.46, .10, '#f5d76e', .06), (-.19, .12, '#8fd0c7', -.05), (.19, .11, '#f2a38c', .04), (.46, .10, '#f5d76e', -.07), (-.38, -.14, '#f2a38c', -.04),
             (-.10, -.12, '#f7f2e6', .05), (.14, -.15, '#8fd0c7', .03), (.42, -.13, '#f7f2e6', -.05), (-.24, -.31, '#8fd0c7', .07), (.28, -.31, '#f5d76e', .02))
    for i, (dx, dz, c, a) in enumerate(notes):
        dx, dz = dx * 1.42, dz * 1.30 + .005                                  # spread over the bigger board
        B(f"Note{i}", (x + dx, y - .041, z + dz), (.18, .003, .18), M("note" + c, c, .9), 0, (0, a, 0))
        ball(f"Pin{i}", (x + dx, y - .049, z + dz + .070), .011, M("pin%d" % (i % 3), ('#b5182f', '#13274f', '#e8a21c')[i % 3], .3))


# ---- right wall -------------------------------------------------------------------------
def screen():
    x, y, w, h, z = 3.57, .53, 1.70, .96, 1.64
    rod("ScreenCase", (x - .03, y - w / 2 - .07, z + h / 2 + .10), (x - .03, y + w / 2 + .07, z + h / 2 + .10), .045, M("whitemetal", '#eceae4', .4), seg=28)
    B("ScreenBlack", (x, y, z), (.006, w, h + .16), M("screenblack", '#15171a', .9), 0)
    B("ScreenWhite", (x - .005, y, z), (.006, w - .08, h), M("screenwhite", '#f2f1ec', .85), 0)
    rod("ScreenBar", (x - .004, y - w / 2 - .02, z - h / 2 - .09), (x - .004, y + w / 2 + .02, z - h / 2 - .09), .015, M("screenblack", '#15171a', .9))


def beanbag():
    """A slouchy beanbag under the book shelves, turned toward the middle of the room."""
    c, mat, U, V = Vector((0, 0, 0)), M("beanbag", '#b8643f', .9), 48, 24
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
    ob = add("Beanbag", bm, mat, smooth=True)
    ob.location = (1.70, 1.62, 0); ob.rotation_euler = (0, 0, math.atan2(-.55 - 1.62, 0 - 1.70))     # its seat faces the visitor
    # then pushed back until its fullest side all but touches the back wall, as a beanbag gets shoved
    bpy.context.view_layer.update()
    back = max((ob.matrix_world @ v.co).y for v in ob.data.vertices)
    ob.location.y += ROOM_Y[1] - .012 - back


def backpack():
    """A school backpack on the floor under the screen, leaning back on the wall."""
    def build():
        navy, tan, dark, zip_ = M("packnavy", '#2c4a66', .8), M("packtan", '#b08a5c', .75), M("packdark", '#1a2633', .7), M("zip", '#c9c2b0', .35, .6)
        B("PackBody", (0, 0, .23), (.17, .32, .42), navy, .065)
        B("PackBase", (0, 0, .035), (.172, .322, .07), tan, .03)
        B("PackPocket", (-.095, 0, .15), (.05, .25, .20), navy, .03)
        B("PackPocketFlap", (-.118, 0, .245), (.012, .23, .03), tan, .006)
        rod("PackZip", (-.123, -.10, .245), (-.123, .10, .245), .003, zip_, seg=6)
        for s_ in (-1, 1):
            rod(f"PackZipTab{s_}", (-.125, s_ * .06, .245), (-.128, s_ * .06, .22), .004, zip_, seg=6)
            B(f"PackSidePocket{s_}", (.005, s_ * .163, .14), (.12, .03, .16), dark, .012)
        ring("PackHandle", (.03, 0, .445), .045, .008, dark, (R90, 0, 0), 24)
        rod("PackTopZip", (-.04, -.13, .43), (-.04, .13, .43), .003, zip_, seg=6)
    placed(Matrix.Translation((3.43, .98, 0)) @ Matrix.Rotation(math.radians(8), 4, 'Z') @ Matrix.Rotation(math.radians(9), 4, 'Y'), build)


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
        # a thin-bezel black panel with a slim chin, a VESA plate behind, and a light bar clipped on top
        B(f"Mon{tag}Panel", (0, .010, 0), (.640, .016, .372), matte, .004); B(f"Mon{tag}Chin", (0, .002, -.180), (.636, .004, .012), matte, .002)
        B(f"Mon{tag}Glass", (0, -.0015, .004), (.630, .004, .358), black, .001)
        B(f"Mon{tag}Back", (0, .030, -.01), (.30, .026, .22), matte, .02); B(f"Mon{tag}Vesa", (0, .047, -.01), (.11, .012, .11), matte, .004)
        screen_(tag)
        rod(f"Mon{tag}Bar", (-.25, -.004, .206), (.25, -.004, .206), .0115, matte, seg=20)
        B(f"Mon{tag}BarClip", (0, .016, .196), (.05, .044, .022), matte, .004); B(f"Mon{tag}BarHook", (0, .034, .170), (.05, .010, .05), matte, .003)
        for s_ in (-1, 1): rod(f"Mon{tag}BarCap{s_}", (s_ * .25, -.004, .206), (s_ * .256, -.004, .206), .0118, M("barcap", '#3a3d42', .4, .5), seg=20)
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
    MON_Z = .36                                                              # the panels' centres above the desk top, up on the arms
    for tag, s, show in (("L", 1, wallpaper), ("R", -1, code)):
        p = c + t * s * .336
        placed(spot(p.x, p.y, top + MON_Z, math.radians(135 + s * 9 + 90)), lambda: monitor(tag, show))
    for ob in sc().collection.all_objects:
        if ob.name.startswith("Mon") and any(k in ob.name for k in ("Glow", "Text", "Glass", "Line", "Wave", "File", "Side")): ob.visible_glossy = False       # no mirrored screens in the piano
    def mount():
        """In the desk corner's frame (x across, -y toward the chair): a long curved base with a speaker grille, a pole
        rising from it, a jointed arm out to each panel's back, a webcam on its own mast, and a dock on the base."""
        arc = [(.44 * math.sin(a), -.04 + .06 * (1 - math.cos(a))) for a in (math.radians(-62 + 124 * k / 24) for k in range(25))]
        foot = [(x_, y_ - .05) for x_, y_ in arc] + [(x_, y_ + .05) for x_, y_ in reversed(arc)]
        plate("MountBase", foot, .040, matte, (0, 0, .020), (0, 0, 0), .012)
        plate("MountGrille", [(x_ * .92, y_ - .030) for x_, y_ in arc] + [(x_ * .92, y_ + .030) for x_, y_ in reversed(arc)], .002, M("grille2", '#2a2c30', .9), (0, 0, .041), (0, 0, 0), 0)
        words("MountBrand", "BlueAnt", .016, M("barcap", '#3a3d42', .4, .5), (0, -.0905, .021), (R90, 0, 0), .0004)
        pole = Vector((0, .17, 0))
        rod("MountClamp", pole, pole + Vector((0, 0, .012)), .05, matte, seg=32)
        rod("MountPole", pole + Vector((0, 0, .01)), pole + Vector((0, 0, .50)), .017, matte, seg=24)
        rod("MountCollar", pole + Vector((0, 0, .31)), pole + Vector((0, 0, .35)), .024, matte, seg=24)
        for s_ in (-1, 1):                                                   # each panel: shoulder, gas-spring forearm, wrist, out to the VESA plate
            back = Vector((-s_ * .336, .056, MON_Z - .01))
            elbow = Vector((-s_ * .16, .19, .33)); wrist = Vector((-s_ * .27, .12, MON_Z - .02))
            rod(f"MountUpper{s_}", pole + Vector((0, 0, .33)), elbow, .016, matte, seg=18)
            rod(f"MountFore{s_}", elbow, wrist, .014, matte, seg=18)
            rod(f"MountWrist{s_}", wrist, back, .012, matte, seg=16)
            rod(f"MountJoint{s_}", elbow - Vector((0, 0, .02)), elbow + Vector((0, 0, .02)), .020, matte, seg=18)
        rod("CamMast", pole + Vector((0, 0, .50)), pole + Vector((0, -.04, .66)), .008, matte, seg=12)
        B("Cam", pole + Vector((0, -.05, .675)), (.095, .036, .030), matte, .012)
        rod("CamLens", pole + Vector((0, -.068, .675)), pole + Vector((0, -.072, .675)), .011, black, seg=24)
        rod("CamRing", pole + Vector((0, -.0675, .675)), pole + Vector((0, -.0695, .675)), .0145, M("barcap", '#3a3d42', .4, .5), seg=24)
        B("Dock", (.08, -.035, .062), (.16, .07, .044), M("dock", '#26292d', .5, .3), .006)
        rod("DockKnob", (.135, -.070, .062), (.135, -.076, .062), .016, M("dockknob", '#4f5a3a', .4, .3), seg=24)
        for k in range(3): B(f"DockPort{k}", (.025 + k * .018, -.0703, .066), (.010, .002, .006), black, 0)
        for k, (w_, col) in enumerate(((.034, '#cfcfca'), (.024, '#141516'))):
            B(f"Remote{k}", (.20 + k * .045, -.030, .046), (w_, .11, .012), M("remote%d" % k, col, .5), .005)
    placed(spot(c.x, c.y, top + th / 2, math.radians(135 + 90)), mount)
    k0 = c + n * .36
    def keys():
        """A compact mechanical keyboard in a wooden case, black caps with two orange accents, a trackball mouse."""
        B("DeskPad", (0, 0, .0015), (.86, .32, .003), M("leather2", '#39454c', .7), .001)
        B("Keyboard", (-.04, 0, .014), (.34, .128, .024), M("keywood", '#a8552c', .4, coat=.3), .006)
        B("KeyPlate", (-.04, 0, .027), (.326, .114, .004), matte, .002)
        for r in range(5):
            for j in range(14):
                accent = (r, j) in ((0, 0), (2, 13), (4, 12))
                B(f"Cap{r}{j}", (-.04 - .156 + j * .0240, .044 - r * .022, .034), (.021, .019, .009), M("capaccent" if accent else "keycaps2", '#d9662f' if accent else '#1e2023', .6), .0018)
        B("KeySpace", (-.06, .044 - 5 * .022 + .001, .034), (.12, .016, .008), M("keycaps2", '#1e2023', .6), .002)
        B("Mouse", (.27, .01, .022), (.070, .105, .040), matte, .020)
        ball("MouseBall", (.255, .025, .043), .018, M("trackball", '#5b6066', .25, .2))
        B("Pad", (-.42, .07, .010), (.13, .07, .018), matte, .008)          # the game controller, left of the base
        for s_ in (-1, 1): ball(f"PadGrip{s_}", (-.42 + s_ * .055, .045, .016), .028, matte, (1, 1.3, .7))
        rod("PadLight", (-.42, .108, .011), (-.42, .112, .011), .006, M("padled", '#3dff6e', .4, emit=4.0), seg=10)
    placed(spot(k0.x, k0.y, top + th / 2, math.radians(135 + 90)), keys)
    B("Tower", (2.20, -3.16, .25), (.20, .42, .44), white, .014); B("TowerGlass", (2.303, -3.16, .25), (.004, .36, .38), black, .001)
    # at the right end: a lamp and a photograph of Tanner and his siblings, both facing the chair
    table_frame("DeskPhotoR", PHOTO_RADIO, .177, .236, 2.26, -3.13, top + th / 2, 88, colour='#8a5a34')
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
    """PolyBot's big floor globe: raised relief, matt finish, on a tall walnut stand that leaves its face clear."""
    c, r = Vector((3.07, -.80, .92)), .345                                     # up on its tall tripod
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
    ob = add("GlobeBall", bm, m, smooth=True)
    # the axis leans 12 degrees sideways as seen from the middle of the room; the meridian ring holds both poles and
    # faces the visitor, so it reads as a hoop round the ball. The web app spins the ball about this axis.
    view = Vector((c.x, c.y + .55, 0)).normalized()
    ob.matrix_basis = Matrix.Translation(c) @ Matrix.Rotation(math.radians(12), 4, view) @ Matrix.Rotation(math.radians(-245), 4, 'Z')   # Americas toward the room
    # A library globe's stand: a broad flat brass half-meridian behind the ball (seen edge on, it shows only past the
    # poles, so nothing covers the face) on brass pivots, carried by a brass cup and column; under it a brass crown
    # with three splayed mahogany legs, dark lower ends in brass ferrules, pointed brass feet, and brass stretchers
    # from a hanging centre finial to each leg.
    brass, mahogany, ebony = M("brass", '#b9975a', .3, 1.0), M("globeleg", '#8a3324', .42, coat=.35), M("globelegdark", '#2a1a14', .45, coat=.3)
    axis = Matrix.Rotation(math.radians(12), 3, view) @ Vector((0, 0, 1))
    back = (view - view.dot(axis) * axis).normalized()                          # away from the visitor, square to the axis
    R_ = r + .035
    arc = [c + R_ * (math.cos(t) * axis + math.sin(t) * back) for t in (math.pi * k / 72 for k in range(73))]
    sweep("GlobeMeridian", arc, .026, brass, (.95, .22))                    # a flat band, broad face toward the ball
    for s_ in (-1, 1):
        rod(f"GlobePivot{s_}", c + axis * s_ * (r - .004), c + axis * s_ * (R_ + .016), .009, brass, seg=20)
        ball(f"GlobePivotCap{s_}", c + axis * s_ * (R_ + .018), .014, brass)
    # the meridian's foot sits in a cup on top of the column
    low = c - axis * (R_ + .006)
    hub = Vector((low.x, low.y, 0)); crown_z = .42
    rod("GlobeCupNeck", (low.x, low.y, low.z + .004), (hub.x, hub.y, low.z - .045), .013, brass, seg=20)
    lathe("GlobeCup", (hub.x, hub.y, low.z - .060), [(0, 0), (.022, 0), (.030, .010), (.036, .022), (.032, .026), (0, .026)], brass, 32)
    L_ = low.z - .060 - crown_z                                                 # the short turned column between the crown and the cup
    lathe("GlobeColumn", (hub.x, hub.y, crown_z), [(0, 0), (.030, 0), (.030, .010), (.018, .018), (.015, L_ - .024), (.022, L_ - .016), (.018, L_ - .006), (.020, L_), (0, L_)], brass, 32)
    lathe("GlobeCrown", (hub.x, hub.y, crown_z - .060), [(0, 0), (.040, 0), (.058, .018), (.060, .045), (.048, .060), (0, .060)], brass, 36)
    finial = Vector((hub.x, hub.y, .20))
    rod("GlobeDrop", Vector((hub.x, hub.y, crown_z - .06)), finial, .010, brass, seg=16)
    lathe("GlobeFinial", (hub.x, hub.y, .155), [(0, 0), (.010, .006), (.020, .022), (.016, .040), (.008, .052), (0, .056)], brass, 24)
    for k in range(3):
        a_ = math.radians(150 + 120 * k); d = Vector((math.cos(a_), math.sin(a_), 0))    # one leg toward the wall, two toward the room
        top_ = hub + d * .055 + Vector((0, 0, crown_z - .03)); toe = hub + d * .40 + Vector((0, 0, .055))
        along = lambda t: top_ + (toe - top_) * t
        rod(f"GlobeLegCap{k}", along(-.02), along(.07), .024, brass, seg=20)
        rod(f"GlobeLeg{k}", along(.06), along(.62), .019, mahogany, .017, seg=20)
        rod(f"GlobeLegFerrule{k}", along(.60), along(.66), .019, brass, seg=20)
        rod(f"GlobeLegLow{k}", along(.65), along(1.0), .016, ebony, .013, seg=20)
        rod(f"GlobeFoot{k}", along(.99), Vector((toe.x, toe.y, 0)) + d * .012, .014, brass, .002, seg=20)
        rod(f"GlobeBrace{k}", finial + Vector((0, 0, .02)), along(.55), .0055, brass, seg=10)
        ball(f"GlobeBraceEnd{k}", along(.55), .010, brass)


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


LAMP_BULB = .50                                       # the nightstand lamps' bulbs, above the stand top; build_room.py lights them there


def table_lamp(tag, x, y, top):
    """A tall, slim sea-glass lamp with a tapered linen shade (its bulb and shade glow at night)."""
    brass = M("brass", '#b9975a', .3, 1.0)
    lathe(f"Lamp{tag}Base", (x, y, top), [(0, 0), (.052, 0), (.054, .012), (.034, .03), (.040, .09), (.046, .17), (.040, .25), (.026, .31), (.013, .345), (.011, .36), (0, .36)], M("seaglass", '#8fb9b1', .25, coat=.5), 48)
    rod(f"Lamp{tag}Stem", (x, y, top + .355), (x, y, top + .625), .005, brass, seg=12)
    lathe(f"Lamp{tag}Shade", (x, y, top + .40), [(.092, 0), (.066, .22), (.064, .22), (.089, 0)], M("lampshade", '#f1e6cf', .9), 56)
    ball(f"Lamp{tag}Bulb", (x, y, top + LAMP_BULB), .026, M("bulb", '#ffe6bd', .4, emit=1.2))
    ball(f"Lamp{tag}Finial", (x, y, top + .632), .011, brass)


def nightstands():
    """A walnut nightstand each side of the bed, a lamp in its back corner. (Their photographs moved: Tanner and his
    wife to the piano, Tanner and his siblings to the desk.)"""
    oak, oak2, brass, top = M("bedoak", '#8a5d3b', .45), M("bedoak2", '#9b6b46', .45), M("brass", '#b9975a', .3, 1.0), .57
    for tag, out in (("L", -1), ("R", 1)):
        x, y = STAND_X, STANDS[tag]
        B(f"Stand{tag}Body", (x, y, .375), (.40, .44, .35), oak, .010)
        B(f"Stand{tag}Top", (x, y, top - .015), (.42, .46, .03), oak, .006)
        for k, z in enumerate((.465, .29)):
            B(f"Stand{tag}Drawer{k}", (x + .201, y, z), (.012, .40, .155), oak2, .004)
            rod(f"Stand{tag}Pull{k}", (x + .206, y, z + .03), (x + .224, y, z + .03), .010, brass, seg=16)
        for sx in (-1, 1):
            for sy in (-1, 1): rod(f"Stand{tag}Leg{sx}{sy}", (x + sx * .16, y + sy * .18, .21), (x + sx * .175, y + sy * .195, 0), .017, oak, .011)
        table_lamp(tag, ROOM_X[0] + .145, y + out * .095, top)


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


def sports_wall():
    """Over the bed: three pennants, BYU nearest the corner, the Braves in the middle and the Jazz over the hoop, and
    under the Braves a narrow oak rack with what hangs on it: the bat in the middle on its holder, the glove hung by
    its web on a brass hook to the right, the Braves cap hung by its strap to the left (as the visitor sees them). Pennants are photographs of
    real ones (blender/art/pennants)."""
    w = ROOM_Y[0]
    black, brass = M("rackdark", '#14171a', .5), M("brass", '#b9975a', .3, 1.0)
    L, H = .66, .26
    face = Matrix.Rotation(math.pi, 4, 'Z') @ Matrix.Rotation(R90, 4, 'X')      # FACE_N: local Z toward the room, X to the visitor's right
    for name, cell, x, z, tilt, felt in (("BYU", PEN_BYU, -2.85, 2.38, 4, '#1f2f86'), ("Braves", PEN_BRAVES, RACK_X, 2.34, -5, '#1b2844'),
                                         ("Jazz", PEN_JAZZ, HOOP[0], 2.42, -3, '#5a4a8a')):
        m = Matrix.Translation((x, w, z)) @ face @ Matrix.Rotation(math.radians(tilt), 4, 'Z')
        body = plate("Pennant" + name, [(-L / 2 - .004, H / 2 + .006), (-L / 2 - .004, -H / 2 - .006), (L / 2 + .012, 0)], .004, M("felt" + name, felt, .95), (0, 0, 0), (0, 0, 0), .001)
        body.matrix_basis = m @ Matrix.Translation((0, 0, .004))
        print_tri("PennantPrint" + name, cell, L, H, m @ Matrix.Translation((0, 0, .0063)))
        for s in (-1, 1): ball(f"PennantPin{name}{s}", m @ Vector((-L / 2 + .014, s * (H / 2 - .02), .009)), .007, brass)

    # the rack: a narrow arched oak board with a small bat holder at the top and two brass hooks
    oak, dowel = M("rackoak", '#c08a4e', .45, coat=.25), M("dowel", '#dcbf8a', .5)
    BW, z0, z1 = .54, 1.20, 1.98                                             # the board's width, foot and shoulders
    arch = [(-BW / 2, 0), (BW / 2, 0), (BW / 2, z1 - z0)] + [(BW / 2 * math.cos(math.pi * k / 24), z1 - z0 + .07 * math.sin(math.pi * k / 24) ** .7) for k in range(1, 24)] + [(-BW / 2, z1 - z0)]
    plate("BallRackBoard", arch, .022, oak, (RACK_X, w + .011, z0), FACE_N, .004)
    for s in (-1, 1): rod(f"BallRackScrew{s}", (RACK_X + s * (BW / 2 - .04), w + .022, z1 - .02), (RACK_X + s * (BW / 2 - .04), w + .025, z1 - .02), .006, brass, seg=12)
    # the bat holder: a block with a notch; the bat hangs from it by its knob
    zh = 1.88
    for s in (-1, 1): B(f"BatHolder{s}", (RACK_X + s * .024, w + .062, zh), (.016, .08, .03), oak, .004)
    B("BatHolderBack", (RACK_X, w + .030, zh), (.064, .018, .03), oak, .004)
    prof = [(0, 0), (.021, 0), (.024, .007), (.022, .016), (.0125, .028), (.0125, .27), (.015, .38), (.021, .48), (.029, .60), (.0335, .72), (.0335, .80), (.030, .832), (.018, .839), (0, .840)]
    def bat():
        lathe("Bat", (0, 0, 0), prof, M("batwood", '#6e3b22', .32, coat=.45), 32)
        lathe("BatGrip", (0, 0, 0), [(0, .03), (.0137, .03), (.0137, .24), (0, .24)], black, 32)
    placed(Matrix.Translation((RACK_X, w + .062, zh + .015)) @ Matrix.Rotation(math.pi, 4, 'X'), bat)      # knob on the holder, barrel down

    def hook(tag, x):
        """A brass J-hook screwed to the board: a round plate, an arm out, a tip turned up."""
        z = 1.80
        rod(f"Hook{tag}Plate", (x, w + .022, z), (x, w + .028, z), .016, brass, seg=20)
        sweep(f"Hook{tag}", [(x, w + .026, z), (x, w + .055, z - .004), (x, w + .078, z - .016), (x, w + .088, z - .002), (x, w + .086, z + .014)], .0045, brass, seg=10)
        return Vector((x, w + .080, z - .012))                                    # where what hangs on it rests

    # The glove: a left-hander's (worn on the right hand) black fielder's glove with gold welting, black laces and
    # gold lettering, hung by the lace at the top of its web, fingers up, its back to the room. Built in its own
    # frame (x the visitor's right, y into the wall, z up the fingers), then hung: the visitor's right is world -X.
    def glove():
        leather, gold = M("gloveblack", '#121214', .42, coat=.2), M("glovegold", '#c9a24f', .32, .75)
        lace, patch = M("glovelaceblk", '#070708', .55), M("glovepatch", '#1b1a19', .5)
        face = lambda theta=0.0: (R90, theta, 0)                                # a flat outline (x, up) facing the visitor, turned theta in its plane
        def capsule(w, l, n=10):                                                 # a finger stall's outline: base at 0, a round tip at l
            return [(-w / 2, 0), (w / 2, 0)] + [(w / 2 * math.cos(math.pi * k / n), l - w / 2 + w / 2 * math.sin(math.pi * k / n)) for k in range(n + 1)]
        def at(base, theta, along, across=0.0):                                   # a point on a stall: `along` up it, `across` to its right
            return Vector((base[0] + along * math.sin(theta) + across * math.cos(theta), 0, base[1] + along * math.cos(theta) - across * math.sin(theta)))
        # the back of the hand and the heel, one padded piece from the wrist to the finger roots
        plate("GloveHand", [(-.088, -.100), (.104, -.100), (.124, -.040), (.128, .040), (.100, .072), (-.070, .076), (-.098, .030), (-.100, -.040)], .070, leather, (0, .002, 0), face(), .026)
        # four stalls side by side, touching, the index next to the thumb (the visitor's left), the pinky the widest
        stalls = (((-.048, .030), .050, .205, -.05), ((.003, .034), .050, .226, -.01), ((.054, .032), .050, .214, .04), ((.110, .020), .060, .190, .10))
        for k, (base, w_, l_, th_) in enumerate(stalls):
            plate(f"GloveFinger{k}", capsule(w_, l_), .052, leather, (base[0], -.010, base[1]), face(th_), .019)
            tip = at(base, th_, l_ - .010)
            ball(f"GloveLaceKnot{k}", tip + Vector((0, -.022, .006)), .0065, lace)
            if k < 3:                                                             # gold welting in the seam to the next stall, and a lace across the tips
                nb, nw, nl, nt = stalls[k + 1]
                seam0 = (at(base, th_, .04, w_ / 2) + at(nb, nt, .04, -nw / 2)) / 2; seam1 = (at(base, th_, l_ - .045, w_ / 2) + at(nb, nt, nl - .045, -nw / 2)) / 2
                rod(f"GloveWelt{k}", seam0 + Vector((0, -.037, 0)), seam1 + Vector((0, -.033, 0)), .0028, gold, seg=6)
                rod(f"GloveTipLace{k}", tip + Vector((0, -.020, .004)), at(nb, nt, nl - .010) + Vector((0, -.020, .004)), .0034, lace, seg=6)
        b0, w0, l0, t0 = stalls[3]
        rod("GloveWeltPinky", at(b0, t0, .03, w0 / 2) + Vector((0, -.030, 0)), at(b0, t0, l0 - .04, w0 / 2) + Vector((0, -.026, 0)), .0028, gold, seg=6)
        # the thumb, up the visitor's left, and the laced web between it and the index finger
        tb, tw, tl, tt = (-.080, -.050), .060, .200, -.50
        plate("GloveThumb", capsule(tw, tl), .058, leather, (tb[0], -.006, tb[1]), face(tt), .020)
        rod("GloveThumbWelt", at(tb, tt, .04, tw / 2) + Vector((0, -.036, 0)), at(tb, tt, tl - .04, tw / 2) + Vector((0, -.032, 0)), .0028, gold, seg=6)
        ttip = at(tb, tt, tl - .012)
        web = [(ttip.x + .010, ttip.z - .030), (ttip.x - .006, ttip.z + .030), (-.150, .250), (-.112, .282), (-.076, .262), (-.068, .200), (-.070, .120), (-.100, .080)]
        plate("GloveWeb", web, .020, leather, (0, .006, 0), face(), .006)
        for k in range(5):
            zk = .112 + k * .034
            rod(f"GloveWebLace{k}", (-.150 + k * .006, -.007, zk), (-.072, -.007, zk + .012), .0034, lace, seg=6)
        rod("GloveWebPost", (-.112, -.008, .100), (-.110, -.008, .262), .0036, lace, seg=6)
        ring("GloveHangLoop", (-.112, .002, .292), .013, .0034, lace, (R90, 0, 0), 20)
        # the wrist: a strap with its patch, the lettering on the back, R badges on the thumb and the pinky
        B("GloveStrap", (.010, -.028, -.118), (.170, .030, .052), leather, .016)
        B("GlovePatchEdge", (.010, -.0445, -.118), (.118, .002, .042), gold, .003)
        B("GlovePatch", (.010, -.046, -.118), (.112, .002, .036), patch, .002)
        words("GlovePatchT", "Rawlings", .022, gold, (.010, -.0478, -.113), FACE_S, .0005)
        words("GlovePatchEst", "EST. 1887", .007, gold, (.010, -.0478, -.129), FACE_S, .0003)
        words("GloveBackT", "Rawlings", .044, gold, (.018, -.0372, .018), (R90, math.radians(-18), 0), .0006)      # rising to the right, as on the real one
        for k, (x_, z_) in enumerate(((at(tb, tt, .10).x, at(tb, tt, .10).z), (at(b0, t0, .07).x, at(b0, t0, .07).z))):
            rod(f"GloveBadge{k}", (x_, -.032, z_), (x_, -.039, z_), .016, patch, seg=24)
            ring(f"GloveBadgeRim{k}", (x_, -.039, z_), .016, .0016, gold, (R90, 0, 0), 24)
            words(f"GloveBadgeR{k}", "R", .019, gold, (x_, -.0405, z_), FACE_S, .0004)
    rest = hook("Glove", RACK_X - .125)                                     # its web by the bat, the pinky toward the board's edge
    placed(Matrix.Translation(rest) @ Matrix.Rotation(math.radians(-4), 4, 'Y') @ Matrix.Rotation(math.pi, 4, 'Z') @ Matrix.Translation((.112, -.002, -.292)), glove)

    # The cap: navy crown, red bill and button, a white A on the front, hung on the right hook by its back strap so
    # the crown faces the room and the bill hangs down. Built crown up (+Z), bill toward +Y, then turned onto its back.
    def cap():
        navy, capred, white = M("capnavy", '#1c2b48', .8), M("capred", '#b5182f', .75), M("capwhite", '#f4f2ec', .7)
        lathe("CapCrown", (0, 0, 0), [(.098, 0), (.098, .018), (.092, .052), (.076, .082), (.048, .100), (.016, .107), (0, .108)], navy, 48)
        ball("CapButton", (0, 0, .108), .011, capred)
        for k in range(6): rod(f"CapSeam{k}", (.097 * math.cos(k * math.pi / 3), .097 * math.sin(k * math.pi / 3), .02), (.012 * math.cos(k * math.pi / 3), .012 * math.sin(k * math.pi / 3), .1075), .0016, navy, seg=5)
        for k in range(6):                                                    # an eyelet in each panel
            a_ = (k + .5) * math.pi / 3; rr, zz = .068, .084
            ring(f"CapEyelet{k}", (rr * math.cos(a_), rr * math.sin(a_), zz), .0042, .0012, navy, (.9, 0, a_ + R90), 12)
        # a gently curved bill
        bill = bmesh.new(); rows = []
        for i in range(13):
            a_ = math.pi * i / 12; row = []
            for j in range(5):
                f_ = j / 4; x_ = -.092 * math.cos(a_) * (1 - .06 * f_); y_ = .060 * math.sin(a_) + (.025 + .115 * f_) * math.sin(a_) ** .6
                row.append(bill.verts.new((x_, y_, .004 - .020 * (x_ / .092) ** 2 * f_ - .010 * f_)))
            rows.append(row)
        for i in range(12):
            for j in range(4): bill.faces.new((rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]))
        ob = add("CapBill", bill, capred, smooth=True)
        mod = ob.modifiers.new("Thick", 'SOLIDIFY'); mod.thickness = .006; mod.offset = 0
        # the A, embroidered: two strokes meeting at a point, feet flicked out, a crossbar swept out to the left
        def on_crown(u, v):
            z_ = .030 + v; rr = .098 * math.sqrt(max(0., 1 - (max(0., z_ - .018) / .095) ** 2)) + .0025
            a_ = R90 + u / .098
            return Vector((rr * math.cos(a_), rr * math.sin(a_), z_))          # u > 0: the visitor's right, facing the cap
        strokes = [[(-.030, -.004), (-.024, .008), (-.012, .034), (-.002, .060), (.003, .068)],
                   [(.003, .068), (.010, .050), (.018, .026), (.024, .008), (.034, .000), (.040, .004)],
                   [(-.030, -.004), (-.038, -.002), (-.040, .004)],
                   [(-.036, .028), (-.010, .030), (.016, .031), (.026, .034)]]
        for k, pts in enumerate(strokes): sweep(f"CapA{k}", [on_crown(u, v) for u, v in pts], .0042, white, (1, .45), 10)
    rest = hook("Cap", RACK_X + .15)
    hang = Matrix.Translation(rest) @ Matrix.Rotation(math.radians(30), 4, 'X') @ Matrix.Rotation(-R90, 4, 'X') @ Matrix.Translation((0, .098, -.012))
    placed(hang, cap)


RACK_X = -1.985                                                           # the baseball rack, under the Braves pennant (midway between BYU and the hoop)


HOOP = (-1.12, 1.91)                                                     # x on the front wall, backboard centre height; room/src/hoop.js matches


def hoop():
    """A wall-mounted basketball hoop between the bed and the door: the web app's shooting game aims at it."""
    w, (H_, zb) = ROOM_Y[0], HOOP
    black, white = M("rackdark", '#14171a', .5), M("netwhite", '#f1f0ea', .8)
    orange = M("hooporange", '#e0592a', .4, .3)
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


def door():
    """The way in: a walnut four-panel door in the front wall, cream casing, a brass lever."""
    y, x0, x1, top = ROOM_Y[0], -.46, .46, 2.06
    walnut, walnut2, trim, brass = M("doorwalnut", '#7d5033', .42), M("doorwalnut2", '#87593a', .42), M("windowtrim", '#efe9dd', .5), M("brass", '#b9975a', .3, 1.0)
    B("DoorSlab", (0, y + .016, top / 2 + .004), (x1 - x0, .032, top - .008), walnut, .004)
    # the bevel stays under half the panels' 8 mm: a wider one is clamped flat, and the zero-width faces it leaves still
    # take texture space, baking over the panel's own (a black bar along the upper panel's foot at night)
    for (z0, z1) in ((.16, .88), (1.00, 1.90)):
        for s in (-1, 1): B(f"DoorPanel{z0}{s}", (s * .195, y + .036, (z0 + z1) / 2), (.30, .008, z1 - z0), walnut2, .003)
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
    COL["cur"] = "DecorB"; clock(); wall_shelves(); piano(); guitar(GUITAR_X, 1.84, math.atan2(0 - GUITAR_X, 1.84 + .55)); corkboard(); couch()
    COL["cur"] = "DecorL"; drums(); bed(); nightstands(); sports_wall(); hoop()
    COL["cur"] = "DecorR"; globe(); screen(); rack(); desk(); certificates(); beanbag(); waste_bin(); backpack()
    COL["cur"] = "Shell"; pendant(); beams(); door()
