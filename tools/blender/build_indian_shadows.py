"""Shadow silhouettes for the cars of build_indian_cars.py: one closed, decimated hull per car.
blender -b --factory-startup --disable-autoexec --python build_indian_shadows.py -- <car dir> <out.glb> Name..."""
import sys

import bmesh
import bpy

src, out, *names = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
for name in names:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f'{src}/{name}.glb')
    new = [o for o in bpy.data.objects if o not in before]
    keep = [o for o in new if o.type == 'MESH' and not o.name.startswith('int_')]
    bpy.context.view_layer.update()
    for o in keep:
        o.data = o.data.copy(); o.data.transform(o.matrix_world)
        slots = [i for i, m in enumerate(o.data.materials) if m.name.split('.')[0] in ('glass', 'cabin_lining', 'seam', 'seat_grey')]
        o.parent = None; o.matrix_basis.identity()
        b = bmesh.new(); b.from_mesh(o.data)
        bmesh.ops.delete(b, geom=[f for f in b.faces if f.material_index in slots], context='FACES')
        b.to_mesh(o.data); b.free()
    bpy.ops.object.select_all(action='DESELECT')
    for o in keep: o.select_set(True)
    bpy.context.view_layer.objects.active = keep[0]
    bpy.ops.object.join()
    o = keep[0]
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=.012); bpy.ops.object.mode_set(mode='OBJECT')
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, 2400 / len(o.data.polygons)); m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='d')
    o.data.materials.clear()
    for lay in list(o.data.uv_layers): o.data.uv_layers.remove(lay)
    o.name = 'shadow_' + name; o.data.name = o.name
    for x in set(bpy.data.objects) - before - {o}: bpy.data.objects.remove(x)
    print('SHADOW', name, len(o.data.polygons), [round(v, 2) for v in o.dimensions])
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_materials='NONE')
