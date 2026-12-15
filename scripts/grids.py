"""Compact game grids. Elevation differences are stored modulo 65536."""
import gzip
from pathlib import Path
import numpy as np

def save(name,array):
    values=array.ravel()
    if name=='height':
        delta=np.empty_like(values)
        delta[0]=values[0]
        np.subtract(values[1:],values[:-1],out=delta[1:])
        values=delta
    Path(f'public/{name}.vl').write_bytes(gzip.compress(values.tobytes(),compresslevel=6,mtime=0))

def heights():
    delta=np.frombuffer(gzip.decompress(Path('public/height.vl').read_bytes()),'<u2')
    return np.cumsum(delta,dtype='<u2').reshape(2048,2048)
