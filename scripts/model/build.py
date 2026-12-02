"""Rebuild the four-view glTF with Python, NumPy, SciPy and Pillow."""
from pathlib import Path
from PIL import Image,ImageDraw
import numpy as np
from scipy import ndimage as nd
from scipy.interpolate import PchipInterpolator
from forms import parts
import json

base=Path(__file__).resolve().parents[2]/'model-v4'
sheet=np.array(Image.open(base/'design.webp').convert('RGB'))
# Clean the paper only where it touches the border, preserving opaque white stockings.
wh=(sheet.min(axis=2)>224)&(np.ptp(sheet,axis=2)<17)
seed=np.zeros_like(wh);seed[0]=wh[0];seed[-1]=wh[-1];seed[:,0]=wh[:,0];seed[:,-1]=wh[:,-1]
outside=nd.binary_propagation(seed,mask=wh)
fg=~outside
def smooth(t):
    t=np.clip(t,0,1);return t*t*(3-2*t)
for p in parts:
    r=np.array(p['rows']); p['y0'],p['y1']=r[0,0],r[-1,0]
    p['curve']=PchipInterpolator(r[:,0],r[:,1:],axis=0)
    p['limits']=p['shift'] or [(p['y0'],p['y1'])]*4
def calc(p,t,a):
    y=p['y0']+(p['y1']-p['y0'])*t
    l=p['curve'](y).reshape((*y.shape,4,2))
    mid=l.mean(axis=-1);rad=np.maximum((l[...,1]-l[...,0])*.5,.45)
    s=np.sin(a);c=np.cos(a)
    if p['motion']=='pony':
        taper=1-.91*smooth((t-.84)/.16)
        rad*=taper[...,None]
    if p['mat']=='head':
        # Move the front of the face toward the nose in the original pose.
        s-=.26*np.maximum(c,0)**2*smooth((t-.29)/.24)
        # Recess eye sockets toward the temples while retaining the profile.
        c-=.16*np.sin(2*a)**2*np.maximum(c,0)*smooth((t-.32)/.2)*smooth((.98-t)/.16)
    u=np.stack([s,-c,-s,c],axis=-1)
    xs=mid+rad*u
    ys=np.stack([ya+(yb-ya)*t for ya,yb in p['limits']],axis=-1)
    # Front and rear estimate lateral position. Front-left and front-right
    # profiles independently estimate depth. For a hidden limb its nearer
    # view is the stronger measurement.
    backShare=.15 if p['mat'] in ('fur','hair','silk') else .24
    if p['name']=='Ponytail main lock':backShare=.19+.29*smooth((t-.10)/.66)
    zshare=.24
    if p['name'].startswith('Raised') or p['name'].startswith('Far '):zshare=.62
    xpos=(1-backShare)*(xs[...,0]-263)+backShare*(1104-xs[...,2])
    zpos=(1-zshare)*(680-xs[...,1])+zshare*(xs[...,3]-1551)
    if p['name']=='Raised hand':
        zpos+=16*(1-.55*smooth((t-.65)/.35))
    if p['mat']=='foot':
        # The instep rises between the heel and pad of the sandal.
        arch=np.exp(-((c+.12)/.34)**2)
        y-=4.8*arch*smooth((t-.79)/.21)
    wave=p['fold']*np.sin(7*a+1.4*t)*(.28+.72*t)
    xpos+=rad[...,0]*s*wave;zpos+=rad[...,1]*c*wave
    if p['mat']=='dress':
        y=y+t**4*(6*np.cos(10*a)+7*np.sin(a*.99)+2*np.cos(6*a))
    if p['mat']=='head':
        nose=3.8*np.exp(-((t-.75)/.07)**2)*np.exp(-((a+.29)/.33)**2)
        zpos+=nose
    xyz=np.stack([xpos/128,(873-y)/128,zpos/128],axis=-1)
    return xyz,xs,ys
def material_mask(p,rgb):
    r,g,b=rgb.astype('f').transpose(2,0,1);m=p['mat']
    if m=='hair':return ((r<211)&(b>g*1.08)&(b>r*.81))|((r<75)&(g<60)&(b<85))
    if m in ('skin','ear','fur'):return (r>g*1.018)&(g>b*.96)&(r>103)
    if m=='teal':return ((b>r*1.06)&(g>r*1.05))|(np.max(rgb,axis=2)<89)|((np.ptp(rgb,axis=2)<25)&(b>130))
    if m=='boot':return (r<145)&(g<146)&(b<161)
    if m=='leg':return (r>145)&(g>102)&(b>95)&(r>=g-4)&(r> b-8)
    if m=='arm':return ((r>g*1.02)&(g>b*.94)&(r>147))|((r<111)&(g<104)&(b<122))
    return np.ones(r.shape,dtype=bool)
def patch(p,i,closed=False):
    r=np.array(p['rows']);ya,yb=p['limits'][i]
    x0=int(r[:,1+2*i].min())-3;x1=int(r[:,2+2*i].max())+4
    yt=int(ya);yb1=int(yb)+1
    yy,xx=np.mgrid[yt:yb1,x0:x1]
    t=np.clip((yy-ya)/(yb-ya),0,1)
    bounds=p['curve'](p['y0']+t*(p['y1']-p['y0']))[...,2*i:2*i+2]
    inside=(xx>=bounds[...,0])&(xx<=bounds[...,1])
    rgb=sheet[yt:yb1,x0:x1].copy()
    allow=material_mask(p,rgb)
    if p['mat']=='head' and i==2:
        rr,gg,bb=rgb.astype(float).transpose(2,0,1)
        allow=(bb>gg*.91)&(rr<160)&(bb>rr*.73)
    if p['mat']=='dress' and i==2:
        rr,gg,bb=rgb.astype(float).transpose(2,0,1)
        tail=(rr>gg*1.12)&(gg>bb*1.08)&(yy>365)&(xx>1080)&(xx<1176)
        allow &= ~nd.binary_dilation(tail,iterations=2)
    if p['mat']=='torso':
        rr,gg,bb=rgb.astype(float).transpose(2,0,1)
        allow&=~((bb>gg*1.11)&(bb>rr*.94))
    if p['mat']=='leg':
        # Retain the black garter at the designated height.
        allow|=((yy>463)&(yy<510)&(np.max(rgb,axis=2)<121))
    valid=inside&fg[yt:yb1,x0:x1]&allow
    if not valid.any():valid=inside
    dist,ix=nd.distance_transform_edt(~valid,return_indices=True)
    fill=rgb[tuple(ix)]
    blur=nd.gaussian_filter(fill.astype(float),(2.8,2.8,0))
    blend=(.85*smooth(dist/9))[...,None]
    clean=fill*(1-blend)+blur*blend
    if p['mat']=='head' and i==2:
        a=np.arctan2(xx-1104,yy+12)
        tone=np.sin(62*a+yy*.009)*3+np.cos(95*a)*1.8+np.exp(-((yy-64)/12)**2)*9
        phase=xx-1104
        sweep=phase+14*np.sin((yy-12)/51+phase*.016)
        ridge=(6*np.sin(sweep*.43)+4*np.sin(sweep*.18)+2*np.sin(sweep*.72))
        glint=np.exp(-((yy-72+np.cos(phase*.038)*8)/9)**2)*(8+6*np.cos(sweep*.18))
        scalp=np.clip(np.array([64,41,72])+(ridge+glint+tone)[...,None]*[1,.85,1.05],0,255)
        edges=smooth((np.abs(phase)-39)/14)*valid
        clean=scalp*(1-edges[...,None])+clean*edges[...,None]
    if p['mat']=='torso' and i==2:
        # The band's fastenings and back skin are hidden by the ponytail
        # in the drawing. Reconstruct them under the moving hair.
        rel=(xx-1104)/np.maximum((bounds[...,1]-bounds[...,0])/2,3)
        shade=3*np.cos(rel*2)-3*np.sin(rel*.6)
        skin=np.array([251,220,196])+shade[...,None]
        neckline=246-6*np.abs(rel)
        back=np.where((yy<neckline)[...,None],skin,np.array([43,36,48])+shade[...,None])
        back=np.where((yy>neckline+13)[...,None],np.array([20,106,114])+shade[...,None],back)
        collar=(yy<182+4*np.cos(rel*2)) & (abs(rel)<.71)
        back=np.where(collar[...,None],np.array([30,112,115])+shade[...,None],back)
        clean=back
    if p['mat']=='arm':
        shade=np.clip((xx-bounds[...,0])/np.maximum(1,bounds[...,1]-bounds[...,0]),0,1)
        shade=5*np.sin(shade*np.pi)-3
        band=yy-(229+4*np.sin((xx-310)/27)) 
        if i==2:band=yy-(225-3*np.sin(xx/20))
        if i==3:band=yy-(228+5*np.sin(xx/15))
        clean=np.where(((band>0)&(band<18))[...,None],np.array([49,41,52])+shade[...,None],np.array([252,222,198])+shade[...,None])
    if closed and i!=2:
        im=Image.fromarray(np.uint8(clean));d=ImageDraw.Draw(im)
        if i==0:eyes=[(246,114,8,7),(288,117,10,7)]
        elif i==1:eyes=[(654,114,9,7)]
        else:eyes=[(1577,113,9,7)]
        for x,y,rx,ry in eyes:
            skin=tuple(map(int,sheet[int(y+ry+3),x]))
            d.ellipse((x-rx-1-x0,y-ry-yt,x+rx+1-x0,y+ry+1-yt),fill=skin)
            d.arc((x-rx-x0,y-4-yt,x+rx-x0,y+4-yt),0,180,fill=(65,41,51),width=2)
        clean=np.asarray(im)
    return clean,x0,yt
def paint(p,w,h,closed=False):
    tt,aa=np.meshgrid(np.linspace(0,1,h),np.linspace(-np.pi,np.pi,w),indexing='ij')
    _,xs,ys=calc(p,tt,aa);layers=[]
    for i in range(4):
        col,x0,y0=patch(p,i,closed)
        q=np.stack([ys[...,i]-y0,xs[...,i]-x0])
        layers.append(np.stack([nd.map_coordinates(col[...,j],q,order=1,mode='nearest') for j in range(3)],axis=-1))
    # Paint is attached to the surface at build time. Both sides have their own art.
    c=np.cos(aa);s=np.sin(aa)
    front=smooth((c-.48)/.32);back=smooth((-c-.47)/.32)
    if p['mat']=='head':
        front=smooth((c-.47)/.27);back=smooth((-c-.27)/.32)
    flank=1-front-back
    weights=[front,np.where(s>0,flank,0),back,np.where(s<=0,flank,0)]
    pix=sum(rgb*weight[...,None] for rgb,weight in zip(layers,weights))
    if p['mat']=='leg':
        y=p['y0']+tt*(p['y1']-p['y0'])
        near=p['name'].startswith('Near')
        hem=(488+6*np.sin(aa)) if near else (492+4*np.sin(aa))
        shade=3*np.cos(aa+.4)+1.7*np.sin(2*aa)
        skin=np.array([251,216,193])+shade[...,None];sock=np.array([247,240,240])+shade[...,None]
        delta=y-hem
        underneath=np.where((delta<0)[...,None],skin,sock)
        line=(abs(delta)<.9)|(abs(delta-7)<.9) if near else (delta>-5)&(delta<6)
        trim=np.array([169,155,155]) if near else np.array([51,42,53])
        underneath=np.where(line[...,None],trim+shade[...,None],underneath)
        keep=front*smooth((y-448)/16)*smooth((665-y)/20)
        pix=underneath*(1-keep[...,None])+layers[0]*keep[...,None]
    if p['name']=='Brushed fox tail':
        # Front of tail is occluded by a sleeve near its root. Paint a short
        # continuation of the guard hair into this hidden patch.
        root=(1-smooth((tt-.06)/.23))[...,None]
        hairshade=6*np.sin(61*aa+tt*9)+5*np.sin(17*aa+tt*12)
        cleanfur=np.array([182,119,78])+hairshade[...,None]*[1,.85,.63]
        pix=root*cleanfur+(1-root)*pix
    return Image.fromarray(np.uint8(np.clip(pix,0,255)))

cards=[]
for p in parts:
    r=np.asarray(p['rows'])[:,1:].reshape(-1,4,2)
    w=int(np.clip(3.2*np.max(r[...,1]-r[...,0]),96,820));h=int(max(50,1.32*(p['y1']-p['y0'])))
    p['card']=len(cards);cards.append(paint(p,w,h))
    if p['mat']=='head':paint(p,w,h,True).save(base/'blink.webp',quality=94)

positions={};pages=[];W=1536;H=1536
def newpage():return Image.new('RGB',(W,H),(53,45,53))
page=newpage();x0=y0=rowh=0
for idx,card in sorted(enumerate(cards),key=lambda v:-v[1].height):
    w,h=card.size
    if x0+w+8>W:x0=0;y0+=rowh;rowh=0
    if y0+h+8>H:
        pages.append(page);page=newpage();x0=y0=rowh=0
    positions[idx]=(len(pages),x0+4,y0+4,w,h)
    page.paste(Image.fromarray(np.pad(np.asarray(card),((4,4),(4,4),(0,0)),mode='edge')),(x0,y0))
    x0+=w+8;rowh=max(rowh,h+8)
pages.append(page)
for i,page in enumerate(pages):page.save(base/f'surface-{i}.webp',quality=93,method=5)

g={'asset':{'version':'2.0','generator':'Character Studio / four-view reconstruction'},'scene':0,'scenes':[{'nodes':[]}],'nodes':[],'meshes':[],'accessors':[],'bufferViews':[],'buffers':[],'images':[],'textures':[],'materials':[],'extensionsUsed':['EXT_texture_webp','KHR_materials_unlit'],'extensionsRequired':['EXT_texture_webp']}
for i in range(len(pages)):
    g['images'].append({'uri':f'surface-{i}.webp'})
    g['textures'].append({'extensions':{'EXT_texture_webp':{'source':i}}})
    g['materials'].append({'name':f'Paint {i+1}','pbrMetallicRoughness':{'baseColorTexture':{'index':i},'metallicFactor':0,'roughnessFactor':.94},'extensions':{'KHR_materials_unlit':{}}})
chunks=[bytearray()]
def acc(arr,typ,comp,target,normalized=False,limit=False):
    buf=chunks[-1]
    while len(buf)%4:buf.append(0)
    raw=arr.tobytes()
    view=dict(buffer=len(chunks)-1,byteOffset=len(buf),byteLength=len(raw),target=target)
    buf.extend(raw);g['bufferViews'].append(view)
    a=dict(bufferView=len(g['bufferViews'])-1,componentType=comp,type=typ,count=len(arr))
    if normalized:a['normalized']=True
    if limit:a.update(min=arr.min(0).tolist(),max=arr.max(0).tolist())
    g['accessors'].append(a);return len(g['accessors'])-1

for p in parts:
    # Nearly twice as many longitudinal rings on sinuous pieces keep the
    # silhouette smooth at full zoom.
    levels=int(np.clip((p['y1']-p['y0'])/4.5,16,86))
    n=56 if p['mat'] in ['head','skirt','ruffle','bodice','fur'] else 40
    t,angle=np.meshgrid(np.linspace(0,1,levels),np.linspace(-np.pi,np.pi,n+1),indexing='ij')
    pos=calc(p,t,angle)[0].reshape(-1,3).astype('<f4')
    page,x0,y0,w,h=positions[p['card']]
    uv=np.stack([(x0+.5+(angle+np.pi)/(2*np.pi)*(w-1))/W,(y0+.5+t*(h-1))/H],axis=-1).reshape(-1,2)
    faces=[]
    for i in range(levels-1):
        for j in range(n):
            a=i*(n+1)+j;b=a+n+1
            faces.extend([(a,b,a+1),(a+1,b,b+1)])
    # Caps of a trimmed sleeve or layered hem retain their own interior depth.
    for end in [0,levels-1]:
        row=end*(n+1);center=pos[row:row+n].mean(0)
        center[1]+=(.012 if end==0 else -.012)
        idx=len(pos);pos=np.vstack((pos,center));uv=np.vstack((uv,uv[row+n//2]))
        for j in range(n):faces.append((idx,row+j,row+j+1) if end==0 else (idx,row+j+1,row+j))
    faces=np.array(faces)
    if len(chunks[-1])>260000:chunks.append(bytearray())
    attr={'POSITION':acc(pos.astype('<f4'),'VEC3',5126,34962,limit=True),'TEXCOORD_0':acc(np.rint(uv*65535).astype('<u2'),'VEC2',5123,34962,normalized=True)}
    index=acc(faces.flatten().astype('<u2'),'SCALAR',5123,34963)
    mesh=len(g['meshes']);g['meshes'].append({'name':p['name'],'primitives':[{'attributes':attr,'indices':index,'material':page}]})
    node={'name':p['name'],'mesh':mesh}
    if p['motion']:node['extras']={'motion':p['motion']}
    if p['mat']=='head':node['extras']={'blinkIsland':[(x0+.5)/W,(y0+.5)/H,(w-1)/W,(h-1)/H]}
    g['scenes'][0]['nodes'].append(len(g['nodes']));g['nodes'].append(node)
for i,buf in enumerate(chunks):
    uri=f'form-{i}.bin';(base/uri).write_bytes(buf);g['buffers'].append({'uri':uri,'byteLength':len(buf)})
(base/'figure.gltf').write_text(json.dumps(g,separators=(',',':')))
print(len(parts),'fitted volumes',len(pages),'paint atlases',sum(map(len,chunks)),'geometry bytes')
