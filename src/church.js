// The entrance of Sant'Edoardo faces northeast toward the piazza.
// Keep the loader out of the initial renderer bundle.
export async function addChurch(scene, height) {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
  const { scene: church } = await new GLTFLoader().loadAsync('./church.glb')
  church.position.set(-120.4, height(-120.4, 446.5), 446.5)
  church.rotation.y = 2.46
  church.traverse((part) => {
    if (!part.isMesh) return
    part.castShadow = part.receiveShadow = true
    if (part.material.map) part.material.map.anisotropy = 4
  })
  scene.add(church)
  return church
}
