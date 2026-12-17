import * as T from 'three/webgpu'
import { mix, normalView, positionViewDirection, texture, uv, vec2, vec3 } from 'three/tsl'

// All rooms have the same entrance and two pairs of side lights. Share
// the render targets between venues, never the contents of a frame.
export function windowViews(grain) {
  const banks = [-1, 0, 1].map((side) => {
    const width = side ? 6.98 : 1.33
    const height = side ? 1.88 : 1.19
    const centre = new T.Vector3(side * 5.385, side ? 2.14 : 1.52, side ? 0 : -3.599)
    const right = new T.Vector3(side ? 0 : 1, 0, side)
    const inward = new T.Vector3(-side, 0, side ? 0 : 1)
    const street = new T.RenderTarget(1, 1, {
      resolveDepthBuffer: false,
      storeMultisampledColorBuffer: false,
      storeMultisampledDepthBuffer: false,
    })
    const mirror = new T.RenderTarget(1, 1)
    const glass = new T.MeshBasicNodeMaterial()
    const st = uv()
    const outside = texture(street.texture, st).rgb
    const reflected = texture(mirror.texture, vec2(st.x.oneMinus(), st.y)).rgb
    // Fresnel at two air/glass interfaces, a slight blue transmission
    // tint and a thin band of uneven condensation near the cold seals.
    const incidence = normalView.dot(positionViewDirection).clamp()
    const reflectance = incidence.oneMinus().pow(5).mul(0.92).add(0.08)
    const pane = uv(1)
    const edge = pane.min(pane.oneMinus()).mul(vec2(side ? 3.1 : width, height))
    const speckle = texture(grain, pane.mul(vec2(side ? 6 : 3, 4))).g
    const mist = edge.x.min(edge.y).smoothstep(0, 0.12).oneMinus().mul(speckle).mul(0.22)
    const light = mix(outside.mul(vec3(0.93, 0.97, 1)), reflected, reflectance)
    glass.colorNode = mix(light, light.mul(0.45).add(vec3(0.33, 0.4, 0.45)), mist)
    return { side, width, height, centre, right, inward, street, mirror, glass, _mirrorKey: '' }
  })
  // The two windows along each side share a single projection. Keep the
  // space behind the intervening timber post in the projection too.
  function install(plane, side, z = 0) {
    const { glass, centre, width, height } = banks[side + 1]
    const w = side ? 3.1 : width
    const yaw = (-side * Math.PI) / 2
    const mesh = plane(glass, centre.x, centre.y, centre.z + z, w, height, yaw)
    const g = mesh.geometry
    const st = g.getAttribute('uv')
    g.setAttribute('uv1', st.clone())
    for (let i = 0; i < st.count; i++) {
      st.setXY(i, 0.5 + (z * side + w * (st.getX(i) - 0.5)) / width, 1 - st.getY(i))
    }
  }
  return { banks, install }
}

// Crop each pair of side windows to the visible strip. At the entrance
// they occupy only the edges of the screen. Moving the bounds in whole
// texels keeps the grid stable while we turn to face them.
function through(camera, target, system, bank, low, high, distance, x, y, far, reversed = false) {
  const { width, height } = bank
  const density = target.width / width
  const start = Math.max(0, Math.floor((low + width / 2) * density) - 3)
  const end = Math.min(target.width, Math.ceil((high + width / 2) * density) + 3)
  target.viewport.set(start, 0, end - start, target.height)
  // The glass defines an asymmetric camera frustum. Its near plane
  // clips the exterior facade while preserving the moving eye's parallax.
  const left = start / density - width / 2 - x
  const right = end / density - width / 2 - x
  const bottom = -height / 2 - y
  camera.coordinateSystem = system
  camera._reversedDepth = reversed
  camera.near = distance
  camera.far = far
  camera.projectionMatrix.makePerspective(left, right, bottom + height, bottom, distance, far, system, reversed)
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
}

export function releaseWindowTargets(windows, dispose = true) {
  if (!windows?.banks) return
  for (const bank of windows.banks) {
    bank.street.samples = 0
    bank.street.setSize(1, 1)
    bank.mirror.samples = 0
    bank.mirror.setSize(1, 1)
    if (dispose) {
      bank.street.dispose()
      bank.mirror.dispose()
    }
    bank._mirrorKey = ''
  }
}

export function windowRenderer() {
  const exterior = new T.PerspectiveCamera()
  const reflection = new T.PerspectiveCamera()
  const frustum = new T.Frustum()
  const matrix = new T.Matrix4()
  const local = new T.Vector3()
  return (renderer, scene, room, quality) => {
    const { camera, door, windows } = room
    const { coordinateSystem: system } = renderer
    const reversed = Boolean(renderer.reversedDepthBuffer)
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(
      matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem,
      camera.reversedDepth,
    )
    const target = renderer.getRenderTarget()
    for (const bank of windows.banks) bank.glass.visible = false
    try {
      for (const bank of windows.banks) {
        const { centre, right, inward, side, width, height, street, mirror } = bank
        let low = -width / 2
        let high = width / 2
        for (const plane of frustum.planes) {
          const across = plane.normal.dot(right)
          const margin = plane.distanceToPoint(centre) + (Math.abs(plane.normal.y) * height) / 2
          if (across > 0) low = Math.max(low, -margin / across)
          else if (across < 0) high = Math.min(high, -margin / across)
          else if (margin < 0) high = low
        }
        if (low >= high) continue
        local.subVectors(camera.position, centre)
        const x = local.dot(right)
        const y = local.y
        const distance = local.dot(inward)
        if (distance <= 0) continue
        const samples = quality === 'High' ? 4 : 0
        const pixels = quality === 'High' ? 214 : quality === 'Balanced' ? 164 : 108
        const baseDensity = side ? pixels : pixels * 2.5
        // Clamp window RT resolution to actual drawing-buffer coverage so smaller
        // phone viewports keep crisp 1:1 texels without oversampling beyond screen pixels.
        const drawingWidth = renderer.domElement?.width || (typeof innerWidth === 'number' ? innerWidth : 1920)
        const drawingHeight = renderer.domElement?.height || (typeof innerHeight === 'number' ? innerHeight : 1080)
        const maxHorizontal = side ? Math.max(drawingWidth, drawingHeight) : drawingWidth
        const density = Math.min(baseDensity, maxHorizontal / width, drawingHeight / height)
        const sw = Math.max(1, Math.round(density * width))
        const sh = Math.max(1, Math.round(density * height))
        const mw = Math.max(1, Math.round(density * width * 0.4))
        const mh = Math.max(1, Math.round(density * height * 0.4))
        if (street.samples !== samples || street.width !== sw || street.height !== sh) {
          street.samples = samples
          street.setSize(sw, sh)
          street.dispose()
        }
        const mirrorResized = mirror.width !== mw || mirror.height !== mh
        if (mirrorResized) {
          mirror.setSize(mw, mh)
          bank._mirrorKey = ''
        }
        // Modular rooms can be deep inside an unbroken row of buildings.
        // Fold their three window bays out onto the actual street frontage
        // either side of this shop's surveyed door, clear of exterior trim.
        const [wx, wz] = door.wall
        const yaw = door.yaw + Math.PI
        const u = Math.cos(yaw)
        const v = Math.sin(yaw)
        const along = x + side * 4.15
        const depth = distance - 0.8
        exterior.position.set(
          wx + u * along + v * depth,
          room.height + camera.position.y,
          wz - v * along + u * depth,
        )
        exterior.rotation.y = yaw
        through(exterior, street, system, bank, low, high, distance, x, y, 29500, reversed)
        renderer.setRenderTarget(street)
        renderer.render(scene, exterior)
        // A second, smaller off-axis projection gives a true planar
        // reflection of this room, including its moving staff and lights.
        // Skip only when interiors.js explicitly signals room.mirrorDirty === false
        // and the mirror viewport/pose matches the already-rendered target.
        const mirrorKey = `${room.scene.id}:${mw}x${mh}:${low.toFixed(4)}:${high.toFixed(4)}:${x.toFixed(4)}:${y.toFixed(4)}:${distance.toFixed(4)}`
        if (room.mirrorDirty === false && bank._mirrorKey === mirrorKey) continue
        reflection.position.copy(camera.position).addScaledVector(inward, -2 * distance)
        reflection.rotation.y = Math.PI - (side * Math.PI) / 2
        through(reflection, mirror, system, bank, -high, -low, distance, -x, y, 42, reversed)
        renderer.setRenderTarget(mirror)
        renderer.render(room.scene, reflection)
        bank._mirrorKey = mirrorKey
      }
    } finally {
      for (const bank of windows.banks) bank.glass.visible = true
      renderer.setRenderTarget(target)
    }
  }
}
