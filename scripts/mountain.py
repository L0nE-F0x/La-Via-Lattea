import grids
# usage: python scripts/mountain.py /path/to/dem_tiles
from pathlib import Path
import sys, rasterio
from rasterio.merge import merge
from scipy.ndimage import map_coordinates, gaussian_filter, zoom
from PIL import Image
import numpy as np
np.random.seed(42)
src=Path(sys.argv[1])
def noise(s,n=1024):
    a=np.random.normal(size=(s,s)).astype('f')
    return zoom(a,n/s,grid_mode=True,mode='grid-wrap')
def tile(name,*layers):
    Image.fromarray(np.clip(np.stack(layers,2),0,255).astype('uint8')).save('public/'+name+'.png')
dem,transform=merge(sorted(src.glob('Copernicus*.tif')),bounds=(6.4,44.71,7.1,45.2))
z,x=np.indices((2048,2048),dtype='f')*24
x-=32768; z-=24576
i,j=(~transform)*(6.88+x/78900,44.96-z/111130)
h=map_coordinates(dem[0],[j-.5,i-.5],mode='nearest')
h=gaussian_filter(h,.64)
print('range',h.min(),h.max(),h[1024,1365],flush=True)
grids.save('height',(h*8).round().astype('<u2'))
v,u=np.gradient(h,24)
light=(v*.52+u*.78+.6)/np.sqrt(1+u*u+v*v)
c=light*52+(h-1500)*.05
tile('relief',c+11,c+33,c+52)
# Periodic texture channels: striated rock, powder, cloud density
n=sum(noise(2**k)*.66**(k-2) for k in range(2,11))
rock=np.zeros_like(n)
y,x=np.indices(n.shape)
for k in range(3,11):
    base=noise(2**k)
    rock+=np.abs(map_coordinates(base,[y*3+n*19+x,x+n*17],mode='grid-wrap'))*.86**(k-3)
clouds=sum(noise(2**k)*.6**(k-2) for k in range(2,10))
tile('grain',(rock-rock.mean())*54+128,noise(1024)*29+noise(64)*12+n*14+128,clouds*47+128)
