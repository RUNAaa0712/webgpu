"""Prepare facial expression maps and fringe paint from the four-view sheet."""
from pathlib import Path
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import distance_transform_edt, map_coordinates, gaussian_filter
from PIL import Image, ImageDraw
from forms import parts

ROOT=Path(__file__).resolve().parents[2]
OUTPUT=ROOT/'model-v5'
OUTPUT.mkdir(exist_ok=True)
sheet=np.asarray(Image.open(ROOT/'model-v4/design.webp').convert('RGB'))
rows=np.array(parts[0]['rows'])
shape=PchipInterpolator(rows[:,0],rows[:,1:],axis=0)
t,angle=np.meshgrid(np.linspace(0,1,300),np.linspace(-np.pi,np.pi,768),indexing='ij')
y=rows[0,0]+t*(rows[-1,0]-rows[0,0])
edges=shape(y).reshape(*t.shape,4,2)
middle=edges.mean(axis=-1)
rad=(edges[...,1]-edges[...,0])*.5
def smooth(x):
    x=np.clip(x,0,1)
    return x*x*(3-2*x)
co=np.cos(angle);si=np.sin(angle)
fx=middle[...,0]+rad[...,0]*(si-.14*np.maximum(co,0)**2*smooth((t-.29)/.24))
# Register nose, iris, temple and ear on each profile to the same anatomical
# positions on the unwrapped face, blending the correction out above the brow.
# Use the same recessed cheek section as the mesh, so both temples and ears
# have a one-to-one projection in a strict profile. Only register the iris;
# the surrounding hairline and ears keep their observed widths.
cheek=smooth((t-.25)/.29)*smooth((1.02-t)/.20)
knots=[0,.11,.20,.31,.47,.63,.79,.94,1.09,1.31,np.pi/2]
profile=np.interp(np.abs(angle),knots,[0,.055,.127,.163,.190,.221,.255,.305,.355,.427,.50])
section=np.where(co>0,co*(1-cheek)+(1-2*profile)*cheek,co)
side=middle[...,1]-rad[...,1]*section
opp=middle[...,3]+rad[...,3]*section
eye_band=np.exp(-((y-114)/14)**2)
side+=1.4*np.exp(-((angle-.49)/.43)**2)*eye_band
opp-=1.7*np.exp(-((angle+.30)/.40)**2)*eye_band
back=middle[...,2]-rad[...,2]*si
fw=smooth((co-.62)/.27)
bw=smooth((-co-.45)/.28)
flank=1-fw-bw
weights=[fw,np.where(si>=0,flank,0),bw,np.where(si<0,flank,0)]
def face_frame(closed):
    src=Image.fromarray(sheet.copy())
    if closed:
        draw=ImageDraw.Draw(src)
        for x,yy,rx,ry in [(246,114,8,8),(288,117,11,8),(654,114,8,7),(1578,112,8,7)]:
            skin=tuple(map(int,sheet[yy+ry+2,x]))
            draw.ellipse((x-rx-1,yy-ry,x+rx+1,yy+ry+1),fill=skin)
            draw.arc((x-rx,yy-4,x+rx,yy+4),0,180,fill=(63,35,45),width=2)
    src=np.array(src)
    result=np.zeros((*t.shape,3))
    for k,x in enumerate([fx,side,back,opp]):
        lo,hi=int(rows[:,1+2*k].min())-4,int(rows[:,2+2*k].max())+5
        region=src[30:164,lo:hi]
        rr,gg,bb=region.transpose(2,0,1).astype(float)
        valid=(np.min(region,axis=2)<226)|(np.ptp(region,axis=2)>16)
        if k==2:valid&=(bb>=gg)&(rr<154)&(bb>rr*.76)
        _,inds=distance_transform_edt(~valid,return_indices=True)
        clean=region[tuple(inds)]
        if k==2:
            yy,xx=np.mgrid[30:164,lo:hi];zz=xx-1104
            u=zz+.0019*(yy-71)**2*np.sign(zz)
            strands=5*np.cos(u*.31)+3*np.sin(u*.69)+5*np.sin(u*.14)
            luster=9*np.exp(-((yy-70+6*np.cos(zz*.07))/12)**2)
            fill=np.array([61,38,68])+(strands+luster)[...,None]*[1,.89,1.06]
            mix=smooth((abs(zz)-34)/15)[...,None]
            clean=clean*mix+fill*(1-mix)
        q=np.stack([y-30,x-lo]);rgb=np.stack([map_coordinates(clean[...,j].astype(float),q,order=1,mode='nearest') for j in range(3)],axis=2)
        result+=weights[k][...,None]*rgb
    return Image.fromarray(np.uint8(np.clip(result,0,255)))
face_frame(False).save(OUTPUT/'face.webp',quality=95)
face_frame(True).save(OUTPUT/'blink.webp',quality=95)
# Remove face pixels under the bangs, so a free tip keeps hair colour on its
# turned edge. The original painted strand highlights are preserved.
roi=sheet[25:185,200:355];r,g,b=roi.transpose(2,0,1).astype(float)
valid=(r<200)&(b>g*1.06)&(b>r*.76)
_,ijk=distance_transform_edt(~valid,return_indices=True)
Image.fromarray(roi[tuple(ijk)]).save(OUTPUT/'fringe.webp',quality=95)
