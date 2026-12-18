import {
  isTextureReleasePaused,
  isTextureReleased,
  markTextureRestored,
  releaseAfterUpload,
} from './texture-memory.js'

// Keep one geometry and texture per part across all streamed neighbourhoods.
// Failed loads leave the playable procedural rig, car or chalet in place.
const models = new Map()
const resolved = new Map()
const assetTextures = new Map()
const restoringAssets = new Map()
const configurators = []
let loaderPromise = null
let loaderInstance = null

const MATERIAL_TEXTURE_SLOTS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
]

function collectSceneTextures(scene) {
  const textures = []
  const seen = new Set()
  const sourceCounts = new Map()
  scene.traverse((part) => {
    if (!part.isMesh) return
    const mats = Array.isArray(part.material) ? part.material : [part.material]
    for (const mat of mats) {
      if (!mat) continue
      for (const slot of MATERIAL_TEXTURE_SLOTS) {
        const tex = mat[slot]
        if (!tex || seen.has(tex)) continue
        seen.add(tex)
        textures.push(tex)
        if (tex.source) sourceCounts.set(tex.source, (sourceCounts.get(tex.source) ?? 0) + 1)
      }
    }
  })
  return { textures, sourceCounts }
}

function disposeTransientScene(scene) {
  const geometries = new Set()
  const materials = new Set()
  scene.traverse((part) => {
    if (!part.isMesh) return
    if (part.geometry) geometries.add(part.geometry)
    const mats = Array.isArray(part.material) ? part.material : [part.material]
    for (const mat of mats) if (mat) materials.add(mat)
  })
  for (const g of geometries) g.dispose()
  for (const m of materials) m.dispose()
}

// Netlify caches unversioned models for a week. Both the original loader
// and texture restoration must request the rebuilt forest on a return visit.
const winterTrees = new Set(['spruce.glb', 'fir.glb', 'peccio.glb', 'cembra.glb', 'larice.glb'])
export function modelURL(file) {
  if (file === 'towns/arredo.glb' || file === 'towns/campi.glb') return './' + file + '?v=42'
  return './' + file + (winterTrees.has(file) ? '?v=40' : '')
}

// A .vlm is a self-contained GLB with lossless compression. These are
// local assets. A failed fetch leaves the same game shell as a missing GLB.
export async function readModel(asset) {
  if (!asset.endsWith('.vlm')) return (await getGLTFLoader()).loadAsync(modelURL(asset + '.glb'))
  const [loader, file] = await Promise.all([getGLTFLoader(), fetch('./' + asset)])
  if (!file.ok) throw Error('Missing ' + asset)
  const data = await new Response(file.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  return loader.parseAsync(data, '')
}

function restoreAssetTextures(asset) {
  const existing = assetTextures.get(asset)
  if (!existing?.length) return Promise.resolve()
  const inflight = restoringAssets.get(asset)
  if (inflight) return inflight
  const promise = readModel(asset)
    .then(({ scene: fresh }) => {
      const { textures: freshTextures } = collectSceneTextures(fresh)
      const count = Math.min(existing.length, freshTextures.length)
      for (let i = 0; i < count; i++) {
        const dst = existing[i]
        const src = freshTextures[i]
        if (!src?.image) continue
        dst.flipY = src.flipY
        dst.image = src.image
        dst.needsUpdate = true
        markTextureRestored(dst)
        // Detach transferred image so disposing the transient scene never closes it.
        src.image = null
      }
      disposeTransientScene(fresh)
    })
    .catch((err) => {
      console.warn('GLB texture restore failed for', asset, err)
    })
    .finally(() => {
      restoringAssets.delete(asset)
    })
  restoringAssets.set(asset, promise)
  return promise
}

function restoreAssetIfReleased(asset) {
  const textures = assetTextures.get(asset)
  if (!textures?.length) return null
  if (!textures.some((tex) => isTextureReleased(tex))) return null
  return restoreAssetTextures(asset)
}

export async function restoreReleasedModels(assets) {
  const tasks = []
  for (const asset of assets) {
    const task = restoreAssetIfReleased(asset)
    if (task) tasks.push(task)
  }
  if (tasks.length) await Promise.allSettled(tasks)
}

export function configureGLTFLoader(fn) {
  if (typeof fn !== 'function') return
  configurators.push(fn)
  if (loaderInstance) fn(loaderInstance)
}

export function getGLTFLoader() {
  if (!loaderPromise) {
    loaderPromise = import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => {
      loaderInstance = new GLTFLoader()
      for (const fn of configurators) fn(loaderInstance)
      return loaderInstance
    })
  }
  return loaderPromise
}

export function peekModel(asset) {
  return resolved.get(asset) ?? null
}

export function loadModel(asset) {
  if (!models.has(asset)) {
    models.set(
      asset,
      readModel(asset)
        .then(({ scene }) => {
          scene.traverse((part) => {
            if (!part.isMesh) return
            part.geometry.userData.shared = true
            part.castShadow = part.receiveShadow = true
            if (part.material.map) part.material.map.anisotropy = 4
          })
          const { textures, sourceCounts } = collectSceneTextures(scene)
          if (textures.length) {
            assetTextures.set(asset, textures)
            for (const tex of textures) {
              // Only release textures with an exclusive backing source so a
              // shared ImageBitmap is never closed before a sibling uploads.
              if (tex.source && (sourceCounts.get(tex.source) ?? 0) > 1) continue
              releaseAfterUpload(tex, () => restoreAssetTextures(asset))
            }
          }
          resolved.set(asset, scene)
          return scene
        })
        .catch((error) => {
          console.warn('Using fallback for', asset, error)
          return null
        }),
    )
  }
  const pending = models.get(asset)
  // Secondary preview renderers (e.g. fittingRoom) pause texture release while
  // open; re-hydrate any already-released GLB textures before handing the scene
  // to the secondary context so its WebGL 2 upload never sees a closed bitmap.
  if (isTextureReleasePaused()) {
    return pending.then(async (scene) => {
      if (!scene) return null
      const restore = restoreAssetIfReleased(asset)
      if (restore) await restore
      return scene
    })
  }
  return pending
}
