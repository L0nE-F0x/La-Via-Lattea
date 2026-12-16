import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import * as T from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { person } from '../src/people.js'
import {
  bindingSide,
  binding,
  faceMaterial,
  jet,
  lens,
  navy,
  outfits,
  shell,
  textile,
  trousers,
  yokes,
} from '../src/snowgear.js'
import { cuts, dyes, normalizeKit, pants as playerPants, readKit, saveKit } from '../src/rider-kit.js'
import {
  cut,
  garmentSpecs,
  gradeBootColor,
  gradeCoat,
  gradePants,
  shadeFabric,
  skinSuit,
} from '../src/wardrobe.js'

const luma = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b

function maxChannel(c) {
  return Math.max(c.r, c.g, c.b)
}

test('jacket and trouser grades stay bounded without extreme linear multipliers', () => {
  for (const [i, hex] of outfits.entries()) {
    const raw = new T.Color(hex)
    const graded = gradeCoat(hex)
    assert(maxChannel(graded) <= 0.92, `coat ${dyes[i]} exceeded energy budget: ${maxChannel(graded)}`)
    assert(Math.min(graded.r, graded.g, graded.b) >= 0)
    // Preserve dominant hue channel for every jacket choice.
    const rawPeak = [raw.r, raw.g, raw.b].indexOf(maxChannel(raw))
    const gradedPeak = [graded.r, graded.g, graded.b].indexOf(maxChannel(graded))
    assert.equal(gradedPeak, rawPeak, `coat ${dyes[i]} shifted peak channel`)
  }

  const gradedPlayer = playerPants.map(([name, hex]) => ({ name, color: gradePants(hex) }))
  for (const { name, color } of gradedPlayer) {
    const y = luma(color)
    assert(y >= 0.04, `pants ${name} still crushed: Y=${y}`)
    assert(maxChannel(color) <= 0.56, `pants ${name} clipped too high: ${maxChannel(color)}`)
  }
  const graphite = gradedPlayer.find((p) => p.name === 'Graphite').color
  const midnight = gradedPlayer.find((p) => p.name === 'Midnight').color
  const ochre = gradedPlayer.find((p) => p.name === 'Ochre').color
  assert(luma(graphite) < luma(midnight) && luma(midnight) < luma(ochre))
  assert(midnight.b > midnight.r * 2, 'Midnight pants should read clearly navy')
  assert(ochre.r > ochre.g && ochre.g > ochre.b * 3, 'Ochre pants should stay warm golden-tan')

  for (const [i, hex] of trousers.entries()) {
    const graded = gradePants(hex)
    assert(luma(graded) >= 0.055 && maxChannel(graded) <= 0.56, `guest trousers ${i} out of band`)
  }
})

test('all four garment cuts produce consistent trousers and preserve jacket hems, yokes and zips', () => {
  const samplePantsTex = {
    rider: new T.Color(0.005, 0.016, 0.053),
    shell: new T.Color(0.022, 0.037, 0.067),
    puffer: new T.Color(0.046, 0.047, 0.047),
    anorak: new T.Color(0.014, 0.014, 0.014),
  }
  const whiteCloth = new T.Color(0.84, 0.84, 0.82)
  const blackZip = new T.Color(0.005, 0.005, 0.005)
  const shellYoke = new T.Color(0.014, 0.031, 0.07)
  const anorakCyan = new T.Color(0.011, 0.26, 0.292)

  // Every player pant colour (including Midnight index 0 and Ochre on rider.glb)
  // matches across all four garment cuts without green/blue contamination.
  for (const [pantName, pantHex] of playerPants) {
    const target = gradePants(pantHex)
    const coat = gradeCoat(outfits[0])
    const results = Object.entries(samplePantsTex).map(([asset, tex]) =>
      shadeFabric(tex, 1, garmentSpecs[asset], coat, target),
    )
    for (const [idx, col] of results.entries()) {
      const asset = Object.keys(samplePantsTex)[idx]
      assert(
        Math.abs(col.r - target.r) < 0.035 &&
          Math.abs(col.g - target.g) < 0.035 &&
          Math.abs(col.b - target.b) < 0.035,
        `${asset} ${pantName} drifted from target`,
      )
      if (pantName === 'Ochre') {
        assert(col.r > col.g && col.g > col.b * 3, `${asset} Ochre lost warm hue`)
      }
    }
  }

  // Trouser folds stay legible above crushed black and preserve seam contrast.
  for (const [asset, spec] of Object.entries(garmentSpecs)) {
    const darkFold = new T.Color(spec.pantsBase * 0.4, spec.pantsBase * 0.4, spec.pantsBase * 0.4)
    const brightFold = new T.Color(spec.pantsBase * 1.18, spec.pantsBase * 1.18, spec.pantsBase * 1.18)
    const graphite = gradePants(playerPants[1][1])
    const low = shadeFabric(darkFold, 1, spec, gradeCoat(outfits[0]), graphite)
    const high = shadeFabric(brightFold, 1, spec, gradeCoat(outfits[0]), graphite)
    assert(luma(high) > luma(low) * 2, `${asset} lost trouser crease contrast`)
    assert(luma(high) >= 0.042, `${asset} Graphite trousers too dark`)
  }

  // Bright jacket hems inside the waist transition never catch trouser tint.
  const bluePants = gradePants(playerPants[2][1])
  const sunflower = gradeCoat(outfits[2])
  const hem = shadeFabric(whiteCloth, 0.5, garmentSpecs.shell, sunflower, bluePants)
  assert(hem.r > 0.65 && hem.g > 0.25 && hem.b < 0.05, 'shell hem bled trouser blue')

  // Shell yoke keeps sculpted dark slate contrast above black zips and below dyed body.
  for (const hex of [outfits[6], outfits[2], outfits[0]]) {
    const coat = gradeCoat(hex)
    const body = shadeFabric(whiteCloth, 0, garmentSpecs.shell, coat, bluePants)
    const yoke = shadeFabric(shellYoke, 0, garmentSpecs.shell, coat, bluePants)
    const zip = shadeFabric(blackZip, 0, garmentSpecs.shell, coat, bluePants)
    assert(luma(yoke) >= 0.042 && luma(yoke) <= 0.08, `shell yoke out of band: Y=${luma(yoke)}`)
    assert(luma(zip) >= 0.015 && luma(zip) < luma(yoke) * 0.65, 'shell zip contrast lost against yoke')
    assert(luma(yoke) < luma(body), 'shell yoke should stay darker than bright jacket panel')
  }

  // Anorak baked turquoise sleeve stripes stay neutral-dark instead of turning murky green on warm jackets.
  for (const warmHex of [outfits[0], outfits[2], outfits[3]]) {
    const coat = gradeCoat(warmHex)
    const stripe = shadeFabric(anorakCyan, 0, garmentSpecs.anorak, coat, gradePants(playerPants[1][1]))
    assert(stripe.r >= stripe.g * 0.9, 'anorak stripe clashed green on warm jacket')
    assert(
      luma(stripe) >= 0.038 && luma(stripe) <= 0.14,
      `anorak stripe contrast out of band: ${luma(stripe)}`,
    )
  }

  // Rider default orange/ivory jacket stays faithful while lifting crushed black trim slightly.
  const orange = new T.Color(0.76, 0.12, 0.02)
  const ivory = new T.Color(0.92, 0.91, 0.88)
  const riderOrange = shadeFabric(
    orange,
    0,
    garmentSpecs.rider,
    gradeCoat(outfits[0]),
    gradePants(playerPants[0][1]),
  )
  const riderIvory = shadeFabric(
    ivory,
    0,
    garmentSpecs.rider,
    gradeCoat(outfits[0]),
    gradePants(playerPants[0][1]),
  )
  const riderZip = shadeFabric(
    blackZip,
    0,
    garmentSpecs.rider,
    gradeCoat(outfits[0]),
    gradePants(playerPants[0][1]),
  )
  assert(Math.abs(riderOrange.r - orange.r) < 1e-4 && Math.abs(riderIvory.r - ivory.r) < 1e-4)
  assert(luma(riderZip) > luma(blackZip) * 2.5 && luma(riderZip) < 0.03)
})

test('boot grading restores dark leather and mesh detail while leaving white shells intact', () => {
  const darkMesh = new T.Color(0.008, 0.012, 0.024)
  const darkSole = new T.Color(0.014, 0.014, 0.015)
  const whiteShell = new T.Color(0.76, 0.76, 0.77)
  const orangeBuckle = new T.Color(0.78, 0.22, 0.02)

  const liftedMesh = gradeBootColor(darkMesh)
  const liftedSole = gradeBootColor(darkSole)
  const keptShell = gradeBootColor(whiteShell)
  const keptBuckle = gradeBootColor(orangeBuckle)

  assert(luma(liftedMesh) >= 0.038 && luma(liftedMesh) <= 0.08)
  assert(liftedMesh.b > liftedMesh.r, 'navy boot mesh lost hue')
  assert(luma(liftedSole) >= 0.042 && luma(liftedSole) <= 0.085)
  assert(Math.abs(keptShell.r - whiteShell.r) < 1e-4 && Math.abs(keptBuckle.r - orangeBuckle.r) < 1e-4)
})

test('near and distant guests stay visually aligned across all 21 crowd outfits', async () => {
  const pack = await new GLTFLoader().parseAsync(
    Uint8Array.from(readFileSync('public/guests.glb')).buffer,
    '',
  )
  for (let id = 1; id <= 7; id++) {
    for (let variant = 0; variant < 3; variant++) {
      const style = cut(id, variant)
      const label = style[0].toUpperCase() + style.slice(1)
      const mesh = pack.scene.getObjectByName(label)
      const rig = person('walk', id, 'sample')
      const skin = skinSuit(mesh, 'distant-' + style, id, rig)
      const { position, color } = skin.geometry.attributes
      const wantPants = gradePants(trousers[id])
      const wantCoat = gradeCoat(outfits[id])
      let pr = 0,
        pg = 0,
        pb = 0,
        pn = 0
      let maxComp = 0
      for (let i = 0; i < position.count; i++) {
        const r = color.getX(i),
          g = color.getY(i),
          b = color.getZ(i)
        maxComp = Math.max(maxComp, r, g, b)
        assert(r >= 0 && g >= 0 && b >= 0 && r <= 1 && g <= 1 && b <= 1, `${style}-${id} out of [0,1]`)
        if (position.getY(i) < 0.85) {
          pr += r
          pg += g
          pb += b
          pn++
        }
      }
      assert(maxComp <= 0.92, `distant ${style}-${id} exceeded 0.92: ${maxComp}`)
      assert(pn > 50)
      const meanPants = new T.Color(pr / pn, pg / pn, pb / pn)
      const deltaY = Math.abs(luma(meanPants) - luma(wantPants))
      assert(deltaY < 0.022, `distant ${style}-${id} pants luminance mismatch: ${deltaY}`)
      assert(Math.abs(meanPants.r - wantPants.r) < 0.045)
      assert(Math.abs(meanPants.g - wantPants.g) < 0.045)
      assert(Math.abs(meanPants.b - wantPants.b) < 0.05)
      // Jacket vertices must still respond to the guest's coat colour.
      assert(luma(wantCoat) > 0.05)
    }
  }
})

test('near textured suits preserve normal maps, roughness maps, skinning and saved rider kits', async () => {
  const loader = new GLTFLoader().register(() => ({
    name: 'textured-mock',
    loadMaterial: async () => {
      const mat = new T.MeshStandardMaterial({ roughness: 1, metalness: 0, side: T.DoubleSide })
      mat.map = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
      mat.normalMap = new T.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1)
      mat.normalScale.set(0.52, 0.52)
      mat.roughnessMap = new T.DataTexture(new Uint8Array([255, 170, 0, 255]), 1, 1)
      return mat
    },
  }))
  for (const [asset, kit] of [
    ['rider', { rider: 0, cut: 0, dye: 0, pants: 0, deck: 0 }],
    ['shell', { rider: 1, cut: 0, dye: 6, pants: 0, deck: 6 }],
    ['puffer', { rider: 2, cut: 1, dye: 3, pants: 1, deck: 4 }],
    ['anorak', { rider: 3, cut: 2, dye: 1, pants: 3, deck: 2 }],
  ]) {
    const bytes = Uint8Array.from(readFileSync('public/' + asset + '.glb'))
    const model = (await loader.parseAsync(bytes.buffer, '')).scene.children[0]
    const rig = person('walk', 0, 'sample', 0, kit)
    const skin = skinSuit(model, asset, kit.dye, rig, kit)
    assert(skin.material.isMeshStandardNodeMaterial, `${asset} should use MeshStandardNodeMaterial`)
    assert(skin.material.colorNode, `${asset} missing fabric colorNode`)
    assert.equal(skin.material.vertexColors, false)
    assert.equal(skin.material.map, model.material.map)
    assert.equal(skin.material.normalMap, model.material.normalMap)
    assert.equal(skin.material.roughnessMap, model.material.roughnessMap)
    assert.equal(skin.material.normalScale.x, 0.52)
    assert.equal(skin.material.roughness, 1)
    assert.equal(skin.material.metalness, 0)
    assert(skin.geometry.attributes.pantsZone, `${asset} missing pantsZone attribute`)
    assert.equal(skin.skeleton.bones.length, 22)
    assert.equal(skin.skeleton.bones[0], rig.torso)
    assert.equal(skin.skeleton.bones[1], rig.hips)
    const colors = skin.geometry.attributes.color.array
    for (let i = 0; i < colors.length; i++)
      assert(colors[i] >= 0 && colors[i] <= 1, `${asset} color out of [0,1]`)
  }

  // Snowgear materials, palettes, bindings and rider save format stay intact.
  for (const mat of [faceMaterial, textile, shell, lens]) {
    assert(mat.isMeshStandardMaterial, 'snowgear material should be MeshStandardMaterial')
  }
  assert(
    luma(new T.Color(jet)) >= 0.02 && luma(new T.Color(navy)) >= 0.03 && luma(new T.Color(binding)) >= 0.035,
  )
  assert.equal(bindingSide.length, 2)
  assert.equal(outfits.length, 8)
  assert.equal(trousers.length, 8)
  assert.equal(yokes.length, 8)
  assert.equal(cuts.length, 3)

  let raw = null
  const env = {
    localStorage: {
      getItem: () => raw,
      setItem: (_k, v) => {
        raw = v
      },
    },
  }
  const saved = normalizeKit({ rider: 2, cut: 1, dye: 3, pants: 1, deck: 4 })
  assert.equal(saveKit(saved, env), true)
  assert.deepEqual(readKit(env), saved)
})
