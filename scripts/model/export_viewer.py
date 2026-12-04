"""Export a static snapshot of the editable figure for package_sculpt.py.

blender -b model-v5/kitsune.blend -P scripts/model/export_viewer.py -- figure.glb
python scripts/model/package_sculpt.py figure.glb
"""
import bpy
from pathlib import Path
import sys
scene=bpy.context.scene
scene.frame_set(1)
head=next(obj for obj in scene.objects if obj.get('blinkIsland') is not None)
material=head.data.materials[0]
nodes=material.node_tree.nodes
mix=next(n for n in nodes if n.label=='Eyelids')
emission=next(n for n in nodes if n.type=='EMISSION')
opened=mix.inputs[1].links[0].from_socket
material.node_tree.links.new(opened,emission.inputs['Color'])
output=Path(sys.argv[sys.argv.index('--')+1]).resolve()
bpy.ops.object.select_all(action='DESELECT')
for obj in scene.objects:
    if obj.type=='MESH':obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(output),export_format='GLB',use_selection=True,export_extras=True,export_morph=False,export_animations=False,export_image_format='WEBP',export_image_quality=95)
