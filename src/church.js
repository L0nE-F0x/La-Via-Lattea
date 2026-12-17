import { grainTile, relief } from './surface-detail.js'
import * as T from 'three/webgpu'
import { materialColor } from 'three/tsl'
import { finish, wallUV } from './alpine-surface.js'
import { getGLTFLoader } from './resort-models.js'

// The entrance of Sant'Edoardo faces northeast toward the piazza.
// Keep the loader out of the initial renderer bundle.
export async function addChurch(scene, height) {
  const loader = await getGLTFLoader()
  const { scene: church } = await loader.loadAsync('./church.glb')
  church.position.set(-120.4, height(-120.4, 446.5), 446.5)
  church.rotation.y = 2.46
  church.traverse((part) => {
    if (!part.isMesh) return
    const coat = new T.MeshStandardNodeMaterial().copy(part.material)
    const stone = finish(wallUV().div(1.22), 3, 0.8)
    coat.colorNode = materialColor.rgb.mul(stone.albedo)
    if (!part.material.normalMap) coat.normalNode = stone.normal
    part.material = relief(coat, wallUV().div(1.6), grainTile.rock, 0.72)
    part.castShadow = part.receiveShadow = true
    if (part.material.map) part.material.map.anisotropy = 4
  })
  scene.add(church)
  church.updateMatrixWorld(true)
  church.traverse((part) => {
    part.matrixAutoUpdate = false
  })
  return church
}
