import { Batch } from './geometry.js'
import { loadModel } from './resort-models.js'

// Keep the hand itself as the wrist anchor. The pass and the tow animation
// both depend on its axes. Poles, carry grips and cutlery use individual fingers.
export async function fitMittens(limbs, carrying) {
  const source = (await loadModel('patrol-mitt'))?.getObjectByProperty('isMesh', true)
  if (!source) return
  for (const { s, hand } of limbs) {
    if (carrying && s < 0) continue
    hand.geometry = source.geometry
    hand.material = source.material
    hand.scale.x = s
  }
}

export async function fitPack(torso) {
  const source = (await loadModel('summit-pack'))?.getObjectByProperty('isMesh', true)
  if (!source) return
  const pack = source.clone()
  pack.name = 'TouringPack'
  pack.rotation.y = Math.PI
  pack.position.set(0, 0.27, -0.178)
  torso.add(pack)

  const webbing = new Batch()
  for (const s of [-1, 1]) {
    const curve = [
      [0.117, 0.445, -0.175],
      [0.131, 0.526, -0.073],
      [0.136, 0.527, 0.067],
      [0.145, 0.452, 0.14],
      [0.144, 0.331, 0.174],
      [0.178, 0.212, 0.14],
      [0.19, 0.155, 0.024],
      [0.152, 0.105, -0.166],
    ]
    for (let i = 1; i < curve.length; i++) {
      const [x, y, z] = curve[i - 1],
        [u, v, w] = curve[i]
      webbing.line(0x1b2433, s * x, y, z, s * u, v, w, i < 6 ? 0.025 : 0.017)
    }
    webbing.box(0x0d1421, s * 0.147, 0.325, 0.177, 0.062, 0.052, 0.048)
    webbing.box(0xfd8c2e, s * 0.147, 0.325, 0.202, 0.03, 0.012, 0.005)
  }
  webbing.line(0x182333, -0.145, 0.328, 0.178, 0.145, 0.328, 0.178, 0.014)
  webbing.box(0x121924, 0.034, 0.328, 0.184, 0.06, 0.041, 0.033)
  webbing.bake(torso)
}
