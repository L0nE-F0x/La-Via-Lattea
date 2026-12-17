import * as T from 'three/webgpu'

// Central texture lifecycle manager:
// 1. Decodes standalone images off the main thread via ImageBitmapLoader.
// 2. Releases CPU-side backing copies (ImageBitmap, static CanvasTexture,
//    static DataTexture) immediately after WebGPURenderer uploads + mipmaps
//    them (via texture.onUpdate), guarded against secondary preview contexts.
// 3. Re-hydrates all registered textures cleanly on WebGL context restore,
//    WebGPU device loss fallback, or anisotropy setting changes.

const registry = new Map()
let mainRendererReady = false
let releasePauseDepth = 0

function canUseImageBitmap() {
  if (typeof window === 'undefined' || typeof createImageBitmap !== 'function' || typeof fetch !== 'function') {
    return false
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : ''
  const safari = /^((?!chrome|android).)*safari/i.test(ua)
  if (safari) {
    const m = ua.match(/Version\/(\d+)/)
    if (m && Number(m[1]) < 17) return false
  }
  const firefox = /Firefox\/(\d+)/i.exec(ua)
  if (firefox && Number(firefox[1]) < 98) return false
  return true
}

let bitmapLoaderFlip = null
let bitmapLoaderRaw = null
let imageLoader = null

function getBitmapLoader(flipY) {
  if (flipY) {
    if (!bitmapLoaderFlip) {
      bitmapLoaderFlip = new T.ImageBitmapLoader()
      bitmapLoaderFlip.setOptions({ premultiplyAlpha: 'none', imageOrientation: 'flipY' })
    }
    return bitmapLoaderFlip
  }
  if (!bitmapLoaderRaw) {
    bitmapLoaderRaw = new T.ImageBitmapLoader()
    bitmapLoaderRaw.setOptions({ premultiplyAlpha: 'none', imageOrientation: 'none' })
  }
  return bitmapLoaderRaw
}

function getImageLoader() {
  if (!imageLoader) imageLoader = new T.ImageLoader()
  return imageLoader
}

export function setMainRenderer(renderer) {
  mainRendererReady = Boolean(renderer)
}

export function pauseTextureRelease() {
  releasePauseDepth++
}

export function resumeTextureRelease() {
  if (releasePauseDepth > 0) releasePauseDepth--
}

export function isTextureReleasePaused() {
  return releasePauseDepth > 0
}

export function isTextureReleased(tex) {
  return Boolean(registry.get(tex)?.released)
}

export function markTextureRestored(tex) {
  const entry = registry.get(tex)
  if (entry) entry.released = false
}

// Decode an image off the main thread when ImageBitmapLoader is supported.
// WebGL 2 ignores UNPACK_FLIP_Y_WEBGL on ImageBitmap inputs, while Three.js
// WebGPU and WebGL 2 BOTH render pre-flipped ImageBitmaps (imageOrientation:
// 'flipY') with tex.flipY = false identically (verified empirically on both
// backends). Using one unified pre-flipped representation ensures shared
// textures work cleanly even when a WebGPU main session opens fittingRoom's
// secondary WebGL 2 preview renderer.
export function setActiveBackend() {
  // Kept as a no-op export for API compatibility; ImageBitmap orientation is
  // unified across WebGPU and WebGL 2.
}

export async function loadBitmapImage(url, { flipY = true } = {}) {
  if (!canUseImageBitmap()) {
    const image = await getImageLoader().loadAsync(url)
    return { image, isBitmap: false, flipY }
  }
  const image = await getBitmapLoader(flipY).loadAsync(url)
  return { image, isBitmap: true, flipY: false }
}

export function applyLoadedImage(tex, loaded) {
  tex.flipY = loaded.flipY
  tex.image = loaded.image
  tex.needsUpdate = true
}

function freeCpuImage(tex) {
  const img = tex.image
  if (!img) return false
  if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) {
    try {
      img.close()
    } catch {
      // Ignore already-closed bitmaps.
    }
    return true
  }
  if (typeof HTMLCanvasElement !== 'undefined' && img instanceof HTMLCanvasElement) {
    if (img.width > 0 || img.height > 0) {
      img.width = 0
      img.height = 0
      return true
    }
    return false
  }
  if (tex.isDataTexture && img && img.data) {
    img.data = null
    if (Array.isArray(tex.mipmaps) && tex.mipmaps.length) tex.mipmaps.length = 0
    return true
  }
  return false
}

export function releaseAfterUpload(tex, restoreFn) {
  if (!tex || typeof restoreFn !== 'function') return tex
  let entry = registry.get(tex)
  if (!entry) {
    entry = { restoreFn, released: false, restoring: null, hooked: false }
    registry.set(tex, entry)
    tex.addEventListener?.('dispose', () => {
      registry.delete(tex)
    })
  } else {
    entry.restoreFn = restoreFn
    entry.released = false
  }
  if (!entry.hooked) {
    entry.hooked = true
    const prevOnUpdate = tex.onUpdate
    tex.onUpdate = (t) => {
      prevOnUpdate?.(t)
      if (!mainRendererReady || releasePauseDepth > 0) return
      const current = registry.get(tex)
      if (!current || current.released) return
      if (freeCpuImage(tex)) {
        current.released = true
      }
    }
  }
  return tex
}

export function restoreTexture(tex, { skipIfLive = false } = {}) {
  const entry = registry.get(tex)
  if (!entry) return Promise.resolve()
  if (skipIfLive && !entry.released && hasLiveImage(tex)) {
    tex.needsUpdate = true
    return Promise.resolve()
  }
  if (entry.restoring) return entry.restoring
  entry.restoring = Promise.resolve()
    .then(() => entry.restoreFn(tex))
    .then(() => {
      entry.released = false
    })
    .catch((err) => {
      console.warn('Texture restore failed', err)
    })
    .finally(() => {
      entry.restoring = null
    })
  return entry.restoring
}

export async function restoreAllTextures() {
  const tasks = []
  for (const tex of registry.keys()) {
    tasks.push(restoreTexture(tex, { skipIfLive: true }))
  }
  await Promise.allSettled(tasks)
}

function hasLiveImage(tex) {
  const img = tex?.image
  if (!img) return false
  if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) return img.width > 0 && img.height > 0
  if (typeof HTMLCanvasElement !== 'undefined' && img instanceof HTMLCanvasElement) {
    return img.width > 0 && img.height > 0
  }
  if (tex.isDataTexture) return Boolean(img.data)
  return true
}

export function updateTextureAnisotropy(tex, samples) {
  if (!tex || tex.anisotropy === samples) return
  tex.anisotropy = samples
  if (isTextureReleased(tex)) {
    restoreTexture(tex)
    return
  }
  if (hasLiveImage(tex)) tex.needsUpdate = true
}

// Shared singleton ./grain.png texture across craft, village landmarks, village
// walls, interiors, window condensation and terrace props.
let grainTex = null
let grainPromise = null

export function sharedGrainTexture() {
  if (grainTex) return grainTex
  if (!canUseImageBitmap()) {
    // Keep TextureLoader.prototype.load path in Node unit tests (when document
    // is mocked) and older browsers so test mocks intercept ./grain.png cleanly,
    // without crashing on bare Node module imports before DOM mocks exist.
    grainTex = typeof document !== 'undefined' ? new T.TextureLoader().load('./grain.png') : new T.Texture()
    grainTex.wrapS = grainTex.wrapT = T.RepeatWrapping
    grainTex.anisotropy = 4
    grainPromise = Promise.resolve(grainTex)
    return grainTex
  }
  grainTex = new T.Texture()
  grainTex.wrapS = grainTex.wrapT = T.RepeatWrapping
  grainTex.anisotropy = 4
  return grainTex
}

export function prepareGrain(existingImage = null) {
  const tex = sharedGrainTexture()
  if (grainPromise) return grainPromise
  const loadGrain = async () => {
    const loaded = await loadBitmapImage('./grain.png', { flipY: true })
    applyLoadedImage(tex, loaded)
    return tex
  }
  const adoptOrLoad = async () => {
    if (existingImage && canUseImageBitmap()) {
      const bitmap = await createImageBitmap(existingImage, {
        premultiplyAlpha: 'none',
        imageOrientation: 'flipY',
      })
      applyLoadedImage(tex, { image: bitmap, isBitmap: true, flipY: false })
      return tex
    }
    return loadGrain()
  }
  releaseAfterUpload(tex, loadGrain)
  grainPromise = adoptOrLoad().catch((err) => {
    console.warn('Grain texture fallback', err)
    return tex
  })
  return grainPromise
}

export function freezeStatic(root) {
  if (!root) return root
  root.updateMatrixWorld(true)
  root.traverse((obj) => {
    obj.matrixAutoUpdate = false
  })
  return root
}
