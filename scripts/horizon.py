"""Bake sun visibility from the elevation grid to use beyond the dynamic shadow map."""
import grids
import numpy as np
from scipy.ndimage import shift, gaussian_filter

elevation = grids.heights().astype('f') / 8
# Compare the sight line toward the afternoon sun with the steepest obstruction.
# Near the viewer the dynamic light already accounts for the local slope.
horizon = np.full_like(elevation, -1)
for step in np.unique(np.geomspace(2, 208, 48).astype(int)):
    obstruction = shift(elevation, (-step * .38 / .77, step), order=1, mode='nearest')
    np.maximum(horizon, (obstruction - elevation) / (step * 24), out=horizon)
ridge = elevation - gaussian_filter(elevation, 18)
horizon -= np.clip(ridge / 2000, -.07, .07)
# Centre range on the sun altitudes used for clear skies and golden hour.
filtered = horizon.reshape(1024, 2, 1024, 2).mean(axis=(1,3))
visibility = np.clip((filtered - .16) * 40, 0, 31).astype('u1') * 8
grids.save('horizon', visibility)
