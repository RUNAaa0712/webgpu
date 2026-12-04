"""Pack a Blender GLB export into the static viewer's glTF with shared paint."""
import json, struct, sys
from pathlib import Path
import numpy as np
path=Path(sys.argv[1]);out=Path(__file__).resolve().parents[2]/'model-v5'
raw=path.read_bytes();length=struct.unpack_from('<I',raw,12)[0];g=json.loads(raw[20:20+length]);data=raw[28+length:]
old_a=g['accessors'];old_v=g['bufferViews'];g['accessors']=[];g['bufferViews']=[];g['buffers']=[]
types={5126:'<f4',5123:'<u2',5121:'u1',5125:'<u4',5122:'<i2',5120:'i1'}
col={'VEC2':2,'VEC3':3,'VEC4':4,'SCALAR':1}
chunks=[bytearray()]
def read(i):
    a=old_a[i];v=old_v[a['bufferView']];n=col[a['type']];dt=np.dtype(types[a['componentType']])
    start=v.get('byteOffset',0)+a.get('byteOffset',0)
    arr=np.ndarray((a['count'],n),dtype=dt,buffer=data,offset=start,strides=(v.get('byteStride',n*dt.itemsize),dt.itemsize))
    if a.get('normalized'):return arr.astype(float)/np.iinfo(dt).max
    return arr
def put(a,kind,target,unit=False,bounds=False):
    buf=chunks[-1];buf.extend(bytes((-len(buf))%4))
    view={'buffer':len(chunks)-1,'byteOffset':len(buf),'byteLength':a.nbytes,'target':target}
    buf.extend(a.tobytes());g['bufferViews'].append(view)
    desc={'bufferView':len(g['bufferViews'])-1,'componentType':kind,'count':len(a),'type':['SCALAR','VEC2','VEC3','VEC4'][a.shape[1]-1]}
    if unit:desc['normalized']=True
    if bounds:desc.update(min=a.min(axis=0).tolist(),max=a.max(axis=0).tolist())
    g['accessors'].append(desc);return len(g['accessors'])-1
for im in g['images']:
    name=im['name'];im.clear();im['uri']='../model-v4/surface-0.webp' if name=='surface-0' else name+'.webp'
for m in g['materials']:
    if 'emissiveFactor' not in m:continue
    pbr={'metallicFactor':0,'roughnessFactor':1,'baseColorFactor':m.pop('emissiveFactor')+[1]}
    if 'emissiveTexture' in m:pbr['baseColorTexture']=m.pop('emissiveTexture')
    m['pbrMetallicRoughness']=pbr;m['extensions']={'KHR_materials_unlit':{}}
for mesh in g['meshes']:
    for p in mesh['primitives']:
        if len(chunks[-1])>280000:chunks.append(bytearray())
        mat=g['materials'][p['material']];lit='KHR_materials_unlit' not in mat.get('extensions',{})
        old=p['attributes'];keys=['POSITION']
        if lit:keys+=['NORMAL']
        if 'baseColorTexture' in mat['pbrMetallicRoughness']:keys+=['TEXCOORD_0']
        if 'COLOR_0' in old:keys+=['COLOR_0']
        arrays=[read(old[k]) for k in keys]
        indices=read(p['indices']).reshape(-1)
        # Flat normals may duplicate every vertex of an unlit mesh. Weld only
        # fully identical drawing attributes, leaving UV and colour seams intact.
        _,unique,reverse=np.unique(np.column_stack(arrays),axis=0,return_index=True,return_inverse=True)
        attr={}
        for key,arr in zip(keys,arrays):
            arr=arr[unique]
            if key=='TEXCOORD_0' and arr.min()>-.001 and arr.max()<1.001:
                attr[key]=put(np.rint(np.clip(arr,0,1)*65535).astype('<u2'),5123,34962,True)
            elif key=='COLOR_0':
                attr[key]=put(np.rint(np.clip(arr,0,1)*255).astype('u1'),5121,34962,True)
            else:attr[key]=put(arr.astype('<f4'),5126,34962,bounds=key=='POSITION')
        p['attributes']=attr
        code=5123 if len(unique)<65536 else 5125
        p['indices']=put(reverse[indices].reshape(-1,1).astype(types[code]),code,34963)
for i,b in enumerate(chunks):
    uri=f'shape-{i}.bin';(out/uri).write_bytes(b);g['buffers'].append({'uri':uri,'byteLength':len(b)})
(out/'figure.gltf').write_text(json.dumps(g,separators=(',',':')))
print(len(g['nodes']),'nodes;',len(chunks),'buffers;',sum(map(len,chunks)),'bytes')
