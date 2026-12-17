import * as T from 'three/webgpu'
import { attribute, texture, uv, vec3 } from 'three/tsl'
import { Batch, group, mesh, random } from './geometry.js'
import { glassView, clad, wallUV } from './alpine-surface.js'
import { darkness } from './daylight.js'
import { matchShopfrontBay } from './sestriere-shops.js'
import { releaseAfterUpload } from './texture-memory.js'

const ATLAS_COLS = 4
const ATLAS_ROWS = 6
const SIGN_COLS = 2
const SIGN_ROWS = 2

// Twenty-four bays share one atlas. Twelve classic alpine shop bays, the cinema, market and
// bespoke glazing for Sestriere's Surf Shoppe (12-13) and Preskige (14-15).
function displays() {
  const c = document.createElement('canvas')
  const paint = () => {
    c.width = 512 * ATLAS_COLS
    c.height = 300 * ATLAS_ROWS
    const ink = c.getContext('2d')
  const rng = random(3849)
  const palette = ['#c94120', '#183e47', '#ebb744', '#e8e1cf', '#2f6b91', '#273142', '#b53537']
  const pick = () => palette[Math.floor(rng() * palette.length)]
  const rect = (fill, x, y, w, h, r = 0) => {
    ink.fillStyle = fill
    ink.beginPath()
    ink.roundRect(x, y, w, h, r)
    ink.fill()
  }
  const glow = (x, y, size) => {
    const g = ink.createRadialGradient(x, y, 0, x, y, size)
    g.addColorStop(0, '#ffe8bb')
    g.addColorStop(0.2, '#ffcd7d91')
    g.addColorStop(1, '#f69b4200')
    rect(g, x - size, y - size, 2 * size, 2 * size)
  }
  const plank = (x, y, w, h, col, lean) => {
    ink.save()
    ink.translate(x, y)
    ink.rotate(lean)
    rect('#120e11aa', -w * 0.5 + 5, -h + 3, w, h, w * 0.48)
    rect(col, -w * 0.5, -h, w, h, w * 0.48)
    rect('#ecf1f1aa', -w * 0.5 + 1, -h + 9, 2, h - 14)
    for (let i = 0; i < 3; i++) rect('#fffff7bc', -w * 0.5, -h + 35 + i * 6, w, i ? 2 : 5)
    rect('#1e2732', -w * 0.42, -h * 0.39, w * 0.84, 18, 3)
    rect('#1e2732', -w * 0.42, -h * 0.59, w * 0.84, 18, 3)
    for (const f of [0.39, 0.59]) {
      rect('#a7aeb6', -w * 0.35, -h * f + 8, w * 0.7, 7, 2)
      rect('#151a26', -w * 0.21, -h * f + 12, w * 0.42, 4)
    }
    ink.restore()
  }
  const jacket = (x, y, tint) => {
    ink.save()
    ink.translate(x, y)
    rect('#d09e70', -2, -13, 4, 18)
    rect('#1d1d26', -20, 1, 40, 27, 9)
    for (const s of [-1, 1]) {
      ink.save()
      ink.rotate(-s * 0.17)
      rect('#281d19', s * 36 - 10, 19, 25, 88, 11)
      rect(tint, s * 36 - 12, 12, 24, 90, 11)
      rect('#24232d', s * 36 - 10, 88, 19, 17, 3)
      rect('#fff4d8', s * 36 - 12, 42, 24, 6)
      ink.restore()
    }
    rect(tint, -32, 10, 64, 102, 12)
    rect('#f8e9d4', -32, 36, 64, 7)
    rect('#25192091', -32, 103, 64, 9, 4)
    rect('#221f26', -2, 7, 4, 103)
    for (const i of [-1, 1]) {
      rect('#1e2732', i * 22 - 2, 71, 4, 22)
      rect('#ffcf88a7', i * 22 + 1, 71, 2, 22)
    }
    rect(tint, -21, 0, 42, 16, 7)
    rect('#2d292d', -14, 0, 28, 9, 4)
    ink.restore()
  }
  const rack = (x) => {
    for (let j = 0; j < 3; j++) {
      const y = 137 + j * 57
      rect('#362820', x - 71, y + 6, 142, 7)
      rect('#bc896d', x - 71, y, 142, 6)
      for (const k of [-1, 1]) {
        const u = x + k * 33
        rect('#151827', u - 26, y - 37, 52, 36, [24, 24, 7, 7])
        rect(pick(), u - 26, y - 43, 52, 34, [22, 22, 4, 4])
        rect('#2c2731', u - 26, y - 29, 52, 12)
        rect('#181b27', u - 21, y - 32, 42, 22, 8)
        const lens = ink.createLinearGradient(0, y - 31, 0, y - 12)
        lens.addColorStop(0, '#ffdb83')
        lens.addColorStop(0.64, '#cc5034')
        lens.addColorStop(1, '#602438')
        rect(lens, u - 18, y - 30, 36, 17, 6)
        rect('#fff8e69e', u - 12, y - 29, 18, 2, 1)
      }
    }
  }
  const glassReflection = () => {
    const sky = ink.createLinearGradient(0, 48, 0, 300)
    sky.addColorStop(0, '#90b5dc95')
    sky.addColorStop(0.45, '#cedbf927')
    sky.addColorStop(0.48, '#63769a55')
    sky.addColorStop(0.86, '#a3cae723')
    sky.addColorStop(1, '#252334c4')
    rect(sky, 0, 0, 512, 300)
    for (let j = 0; j < 88; j++) {
      const x = rng() * 512
      const y = 189 + 8 * Math.sin(x * 0.03)
      ink.beginPath()
      ink.moveTo(x - 10, y)
      ink.lineTo(x, y - 18 - rng() * 68)
      ink.lineTo(x + 11, y)
      ink.fillStyle = '#18283326'
      ink.fill()
    }
    ink.save()
    ink.transform(1, 0, -0.45, 1, 0, 0)
    for (const x of [112, 120, 461]) rect('#e6f3ff28', x, 0, x === 112 ? 4 : 22, 300)
    ink.restore()
  }
  const labels = ['NOLEGGIO SCI', 'SPORT · NEVE', 'SCI & TAVOLE']
  for (let i = 0; i < 12; i++) {
    ink.save()
    ink.translate((i % ATLAS_COLS) * 512, Math.floor(i / ATLAS_COLS) * 300)
    ink.beginPath()
    ink.rect(0, 0, 512, 300)
    ink.clip()
    const door = i < 3
    rect('#402920', 0, 0, 512, 300)
    for (let x = 0; x < 512; x += 16) rect(rng() > 0.5 ? '#845338' : '#74452c', x, 0, 15, 300)
    for (const y of [95, 146, 192, 235]) {
      for (let x = 0; x < 512; x += 36) {
        const h = 12 + rng() * 10
        rect(pick(), x, y - h, 32, h, 3)
        rect('#ffd89d8f', x + 5, y - h + 3, 14, 2)
      }
      rect('#2d1912', 0, y, 512, 12)
      rect('#ce8e55', 0, y, 512, 4)
    }
    rect('#1b11179e', 0, 0, 512, 300)
    for (let x = 34; x < 512; x += 115) glow(x, 68, 160)
    rect('#291f1f', 0, 241, 512, 59)
    rect('#b38366', 0, 240, 512, 6)
    if (door) {
      rect('#171415a8', 142, 55, 228, 245)
      rect('#d99657', 162, 128, 189, 5)
      rect('#1a1411', 170, 189, 175, 70)
      rect('#b27b46', 168, 186, 182, 7)
      glow(254, 121, 132)
      rect('#38251d', 252, 61, 5, 58)
      rect('#402d26', 229, 108, 53, 18, 5)
      rect('#ffe8bd', 231, 126, 49, 6)
      ink.save()
      ink.translate(256, 189)
      for (let j = 0; j < 6; j++) {
        ink.rotate(Math.PI / 3)
        rect('#f4ede7', -1.5, -27, 3, 27)
        for (const side of [-1, 1]) {
          ink.save()
          ink.translate(0, -12)
          ink.rotate(side * 0.8)
          rect('#f4ede7', -1, -10, 2, 11)
          ink.restore()
        }
      }
      ink.restore()
    }
    for (const s of [-1, 1]) {
      const x = 256 + s * 182
      const col = palette[(i + s + 4) % palette.length]
      if ((i + s + 2) % 4 === 0) rack(x)
      else if ((i + s + 2) % 3 === 0) jacket(x, 101, col)
      else if ((i + s) % 2) {
        plank(x - 22, 276, 39, 196, col, -0.09)
        plank(x + 30, 276, 43, 182, pick(), 0.035)
      } else {
        for (let j = 0; j < 3; j++) {
          const color = pick()
          for (const off of [-9, 9]) plank(x + 44 * (j - 1) + off, 276, 15, 188 + 9 * j, color, -0.055)
        }
      }
    }
    if (!door) {
      if (i % 2) {
        for (let j = 0; j < 3; j++) plank(190 + j * 67, 275, 48, 201, pick(), -0.045)
      } else {
        rect('#b69882', 150, 85, 220, 6)
        jacket(207, 101, palette[i % palette.length])
        jacket(305, 101, palette[(i + 3) % palette.length])
      }
    }
    glassReflection()
    rect(['#34291e', '#193939', '#59262a'][i % 3], 0, 0, 512, 58)
    if (door) {
      ink.font = '700 39px "Barlow Condensed", sans-serif'
      ink.textAlign = 'center'
      ink.fillStyle = '#ffe1a0'
      ink.fillText(labels[i], 256, 44, 450)
    } else {
      for (let x = 48; x < 512; x += 138) {
        glow(x, 52, 82)
        rect('#fff1c5', x - 17, 40, 34, 5, 3)
      }
    }
    ink.restore()
  }

  // Custom tiles 12-13: Surf Shoppe (cedar slats, snowboards, boots, tuning bench).
  for (const [slot, isDoor] of [
    [12, false],
    [13, true],
  ]) {
    ink.save()
    ink.translate((slot % ATLAS_COLS) * 512, Math.floor(slot / ATLAS_COLS) * 300)
    ink.beginPath()
    ink.rect(0, 0, 512, 300)
    ink.clip()
    rect('#2b1e18', 0, 0, 512, 300)
    for (let x = 0; x < 512; x += 18) rect((x / 18) % 2 ? '#8f5939' : '#7b492e', x, 0, 16, 300)
    rect('#122a3066', 0, 0, 512, 300)
    for (const x of [96, 256, 416]) glow(x, 78, 165)
    rect('#251b1a', 0, 240, 512, 60)
    rect('#c68f5c', 0, 238, 512, 7)
    if (isDoor) {
      rect('#12262cc4', 132, 58, 248, 242)
      glow(256, 128, 130)
      rect('#1e4952', 180, 190, 152, 66, 4)
      rect('#cf9557', 176, 186, 160, 7)
      plank(68, 276, 44, 198, '#23827b', -0.08)
      plank(444, 276, 44, 196, '#ea9a3d', 0.08)
    } else {
      // Quiver of directional freeride snowboards & splitboards on the left.
      const boardCols = ['#1f7a7a', '#e89b3c', '#cf4f2e', '#f2e4c9']
      for (let j = 0; j < 4; j++)
        plank(62 + j * 52, 274, 42, 188 + (j % 2) * 14, boardCols[j], -0.05 + j * 0.025)
      // Heated boot dryer shelf & alpine workshop pegboard on the right.
      rect('#34231c', 284, 86, 206, 146, 5)
      rect('#b98356', 292, 154, 190, 7)
      rect('#b98356', 292, 212, 190, 7)
      const bootCols = ['#246f76', '#d85531', '#27384d', '#e5a443', '#235c61', '#c73a2d']
      for (let row = 0; row < 2; row++) {
        const by = row === 0 ? 154 : 212
        for (let b = 0; b < 5; b++) {
          const bx = 304 + b * 35
          rect(bootCols[(b + row * 2) % bootCols.length], bx, by - 34, 22, 34, 5)
          rect('#f5e8cf', bx + 4, by - 38, 14, 7, 2)
          rect('#181c24', bx - 2, by - 8, 28, 8, 2)
          rect('#e6b662', bx + 2, by - 22, 18, 3)
        }
      }
      // Workshop pegboard tools above boot shelves.
      for (let t = 0; t < 6; t++) {
        rect('#d8ba84', 304 + t * 29, 98, 6, 36, 2)
        rect('#232934', 300 + t * 29, 108 + (t % 2) * 8, 14, 10, 2)
      }
    }
    glassReflection()
    rect('#123c44', 0, 0, 512, 58)
    rect('#e2aa53', 0, 54, 512, 4)
    ink.font = '700 35px "Barlow Condensed", sans-serif'
    ink.textAlign = 'center'
    ink.fillStyle = '#fff0cc'
    // The entrance already has a raised nameboard over this strip.
    if (!isDoor) for (const x of [58, 156, 256, 356, 454]) rect('#ce9744', x, 22, 4, 4)
    ink.restore()
  }

  // Custom tiles 14-15: Preskige Ski & Snowboard School (piste map, flags, jackets).
  for (const [slot, isDoor] of [
    [14, false],
    [15, true],
  ]) {
    ink.save()
    ink.translate((slot % ATLAS_COLS) * 512, Math.floor(slot / ATLAS_COLS) * 300)
    ink.beginPath()
    ink.rect(0, 0, 512, 300)
    ink.clip()
    rect('#2f221d', 0, 0, 512, 300)
    for (let x = 0; x < 512; x += 20) rect((x / 20) % 2 ? '#7b4d34' : '#6b412a', x, 0, 18, 300)
    rect('#14233b7a', 0, 0, 512, 300)
    for (const x of [110, 256, 402]) glow(x, 76, 160)
    rect('#241c1d', 0, 240, 512, 60)
    rect('#bf8a5a', 0, 238, 512, 7)
    if (isDoor) {
      rect('#132238c8', 132, 58, 248, 242)
      glow(256, 126, 130)
      rect('#183052', 178, 190, 156, 66, 4)
      rect('#e0ad58', 174, 186, 164, 7)
      jacket(74, 114, '#1b3860')
      jacket(438, 114, '#b82f2a')
    } else {
      // Illuminated Sestriere piste map panel in the centre of the school window.
      rect('#573420', 136, 78, 240, 146, 4)
      rect('#e0ad58', 142, 84, 228, 134, 2)
      rect('#dce9f5', 146, 88, 220, 126)
      ink.fillStyle = '#5c7e9e'
      ink.beginPath()
      ink.moveTo(146, 214)
      ink.lineTo(186, 132)
      ink.lineTo(232, 162)
      ink.lineTo(278, 112)
      ink.lineTo(324, 146)
      ink.lineTo(366, 124)
      ink.lineTo(366, 214)
      ink.closePath()
      ink.fill()
      ink.strokeStyle = '#1f70c7'
      ink.lineWidth = 4
      ink.beginPath()
      ink.moveTo(186, 136)
      ink.quadraticCurveTo(222, 174, 256, 198)
      ink.stroke()
      ink.strokeStyle = '#cc3229'
      ink.beginPath()
      ink.moveTo(278, 118)
      ink.quadraticCurveTo(286, 162, 260, 198)
      ink.stroke()
      // Highlighted Cit Roc meeting beacon on the map.
      rect('#e4ab44', 242, 188, 30, 16, 6)
      rect('#152845', 246, 191, 22, 10, 4)
      // Slalom gate flags & instructor jacket flanking the map.
      for (const [fx, col] of [
        [52, '#c8342c'],
        [92, '#21569a'],
      ]) {
        rect(col, fx, 94, 7, 172, 2)
        rect(col, fx + 7, 108, 32, 24, 2)
        rect('#f6e6c4', fx + 7, 118, 32, 5)
      }
      jacket(442, 110, '#1a365d')
    }
    glassReflection()
    rect('#142642', 0, 0, 512, 58)
    rect('#c6382d', 0, 52, 512, 6)
    ink.font = '700 35px "Barlow Condensed", sans-serif'
    ink.textAlign = 'center'
    ink.fillStyle = '#fff0cc'
    if (!isDoor) ink.fillText('SKI & SNOWBOARD SCHOOL', 256, 40, 470)
    ink.restore()
  }

  // Ground floor windows of the cinema and grocery on Piazzale Fraiteve.
  // Each poster is an original illustration. No real screenings are implied.
  for (let col = 0; col < 4; col++) {
    ink.save()
    ink.translate(col * 512, 1200)
    ink.beginPath()
    ink.rect(0, 0, 512, 300)
    ink.clip()
    rect('#211c1c', 0, 0, 512, 300)
    if (col === 0) {
      for (let x = 20; x < 512; x += 120) {
        rect('#b69356', x, 18, 114, 268)
        rect('#292735', x + 5, 23, 104, 258)
        for (let i = 0; i < 12; i++) rect(i % 2 ? '#7d2226' : '#41141a', x + 6 + i * 8.5, 35, 9, 225)
        rect('#c59a5b', x + 4, 149, 107, 9)
        rect('#f2cc93', x + 92, 134, 6, 60)
        glow(x + 54, 43, 70)
      }
    } else if (col === 1) {
      for (let j = 0; j < 3; j++) {
        const x = 18 + j * 161
        rect('#af8850', x, 28, 150, 242)
        rect(['#19405b', '#913226', '#b98a41'][j], x + 6, 34, 138, 230)
        ink.fillStyle = '#ffe5ba'
        ink.beginPath()
        ink.arc(x + 77, 102, 31, 0, Math.PI * 2)
        ink.fill()
        for (let b = 0; b < 5; b++) {
          ink.fillStyle = ['#f3dec3', '#bececf', '#58788c', '#25465a', '#142e3a'][b]
          ink.beginPath()
          ink.moveTo(x + 6, 145 + b * 15)
          ink.lineTo(x + 30 + rng() * 90, 74 + b * 25)
          ink.lineTo(x + 144, 145 + b * 12)
          ink.lineTo(x + 144, 255)
          ink.lineTo(x + 6, 255)
          ink.fill()
        }
        ink.font = '700 22px "Barlow Condensed", sans-serif'
        ink.textAlign = 'center'
        ink.fillStyle = '#fff7dc'
        ink.fillText(['IL COLLE', 'LA NEVE', 'TORINO'][j], x + 75, 220)
        rect('#f6e4c7', x + 34, 235, 80, 2)
        glow(x + 75, 22, 80)
      }
    } else {
      for (let y = 100; y <= 275; y += 55) {
        for (let x = 4; x < 508; x += 22) {
          const h = 18 + rng() * 22
          rect(['#b8432a', '#e1ae50', '#638046', '#eed3ae'][Math.floor(rng() * 4)], x, y - h, 20, h, 5)
          rect('#fff2cc', x + 2, y - h * 0.64, 16, 7, 2)
        }
        rect('#84533a', 0, y, 512, 14)
        rect('#ddad78', 0, y, 512, 3)
      }
      rect('#254535', 0, 0, 512, 46)
      ink.font = '700 29px "Barlow Condensed", sans-serif'
      ink.fillStyle = '#ffefc8'
      ink.textAlign = 'center'
      ink.fillText(col === 2 ? 'ALIMENTARI' : 'PANE   •   SALUMI   •   FORMAGGI', 256, 32)
    }
    glassReflection()
    ink.restore()
  }
  // Other tenancies along the two arcades. Recessed shutters, a bakery,
  // café and bookshop break up what used to be a wall of identical ski racks.
  for (let col = 0; col < 4; col++) {
    ink.save()
    ink.translate(col * 512, 1500)
    ink.beginPath()
    ink.rect(0, 0, 512, 300)
    ink.clip()
    rect('#221c1a', 0, 0, 512, 300)
    const frame = ['#392e2d', '#7a4831', '#274c41', '#5d2d29'][col]
    for (let i = 0; i < 3; i++) {
      const x = 12 + 167 * i
      rect('#c28a50', x, 56, 151, 220)
      rect('#382319', x + 2, 58, 147, 216)
      if (!col) {
        for (let j = 0; j < 24; j++) {
          rect('#574b41', x + 2, 58 + j * 9, 147, 8)
          rect('#7b7064', x + 2, 58 + j * 9, 147, 1)
        }
      } else if (col === 1) {
        for (let j = 0; j < 3; j++) {
          const y = 146 + j * 50
          rect('#eeb765', x + 3, y, 144, 5)
          for (let k = 0; k < 5; k++) {
            const p = x + 6 + k * 28,
              h = 13 + rng() * 12
            rect(k % 2 ? '#a86231' : '#c58d48', p, y - h, 23, h, 10)
            rect('#ffda8c', p + 5, y - h + 3, 11, 4, 2)
          }
        }
      } else if (col === 2) {
        rect('#ae8457', x + 5, 191, 141, 7)
        for (const q of [x + 34, x + 108]) {
          rect('#90623f', q, 202, 8, 68)
          rect('#7c4c35', q - 14, 225, 38, 6)
          rect('#7c4c35', q - 14, 199, 38, 16, 5)
          rect('#eadbb6', q - 3, 178, 17, 13, 3)
        }
      } else {
        for (let j = 0; j < 4; j++) {
          const y = 124 + j * 39
          rect('#d59a54', x + 3, y, 144, 4)
          for (let k = 0; k < 15; k++) {
            const h = 18 + rng() * 17,
              left = x + 5 + k * 9.4
            rect(pick(), left, y - h, 8, h)
            rect('#efd7a7', left, y - 9, 8, 2)
          }
        }
      }
      if (col) {
        rect('#211c19', x + 74, 58, 2, 34)
        rect('#edbe73', x + 58, 84, 34, 12, 5)
        glow(x + 75, 96, 108)
      }
    }
    glassReflection()
    rect(frame, 0, 0, 512, 55)
    rect('#b99669', 0, 52, 512, 2)
    ink.textAlign = 'center'
    ink.font = '700 26px "Barlow Condensed", sans-serif'
    ink.fillStyle = '#edd9af'
    ink.fillText(
      ['', 'P A N E    ·    D O L C I', 'C A F F È', 'L I B R I    ·    G I O R N A L I'][col],
      256,
      34,
    )
    ink.restore()
  }
  }
  paint()
  const atlas = new T.CanvasTexture(c)
  atlas.colorSpace = T.SRGBColorSpace
  atlas.anisotropy = 4
  return releaseAfterUpload(atlas, (tex) => {
    paint()
    tex.needsUpdate = true
  })
}

// Single shared 2x2 atlas for all physical exterior partner signboards and
// street plaques (Surf Shoppe + Preskige), staying bright at night via darkness.
function partnerSignAtlas() {
  const c = document.createElement('canvas')
  const paint = () => {
    c.width = 1024
    c.height = 512
    const g = c.getContext('2d')
  const panel = (col, row, draw) => {
    g.save()
    g.translate(col * 512, row * 256)
    g.beginPath()
    g.rect(0, 0, 512, 256)
    g.clip()
    draw()
    g.restore()
  }
  const crest = (x, y, stroke) => {
    g.strokeStyle = stroke
    g.lineWidth = 4
    g.beginPath()
    g.moveTo(x - 28, y + 14)
    g.lineTo(x - 10, y - 14)
    g.lineTo(x + 6, y + 14)
    g.moveTo(x - 2, y + 2)
    g.lineTo(x + 12, y - 20)
    g.lineTo(x + 30, y + 14)
    g.stroke()
  }

  // Tile (0,0): Surf Shoppe fascia signboard
  panel(0, 0, () => {
    g.fillStyle = '#123e46'
    g.fillRect(0, 0, 512, 256)
    g.strokeStyle = '#e2ae58'
    g.lineWidth = 8
    g.strokeRect(14, 14, 484, 228)
    crest(68, 118, '#e2ae58')
    crest(444, 118, '#e2ae58')
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = '#fff2d0'
    g.font = '700 146px "Barlow Condensed", sans-serif'
    g.fillText('SURF SHOPPE', 256, 134, 323)
  })

  // Tile (1,0): Surf Shoppe street service plaque
  panel(1, 0, () => {
    g.fillStyle = '#16353c'
    g.fillRect(0, 0, 512, 256)
    g.strokeStyle = '#e0ac58'
    g.lineWidth = 7
    g.strokeRect(12, 12, 488, 232)
    g.fillStyle = '#e0ac58'
    g.fillRect(28, 72, 456, 4)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = '#fff0cc'
    g.font = '700 46px "Barlow Condensed", sans-serif'
    g.fillText('SKI & BOARD RENTAL', 256, 44, 440)
    g.fillStyle = '#f4d9a6'
    g.font = '700 38px "Barlow Condensed", sans-serif'
    g.fillText('SNOWBOARDS · SPLITBOARDS · BOOTS', 256, 126, 452)
    g.fillStyle = '#e7a44a'
    g.font = '700 36px "Barlow Condensed", sans-serif'
    g.fillText('TUNING WORKSHOP · VIA PINEROLO 14/D', 256, 192, 452)
  })

  // Tile (0,1): Preskige fascia signboard
  panel(0, 1, () => {
    g.fillStyle = '#142744'
    g.fillRect(0, 0, 512, 256)
    g.strokeStyle = '#e0ac58'
    g.lineWidth = 8
    g.strokeRect(14, 14, 484, 228)
    g.fillStyle = '#c4372c'
    g.fillRect(22, 144, 468, 7)
    crest(68, 92, '#e0ac58')
    crest(444, 92, '#e0ac58')
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = '#fff2d0'
    g.font = '700 86px "Barlow Condensed", sans-serif'
    g.fillText('PRESKIGE', 256, 90, 320)
    g.fillStyle = '#f6dfb2'
    g.font = '700 33px "Barlow Condensed", sans-serif'
    g.fillText('SKI & SNOWBOARD SCHOOL · PIAZZA FRAITEVE 5/P', 256, 194, 460)
  })

  // Tile (1,1): Preskige meeting-point vitrine plaque
  panel(1, 1, () => {
    g.fillStyle = '#182c4b'
    g.fillRect(0, 0, 512, 256)
    g.strokeStyle = '#e0ac58'
    g.lineWidth = 7
    g.strokeRect(12, 12, 488, 232)
    g.fillStyle = '#c4372c'
    g.fillRect(28, 74, 456, 5)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = '#fff0cc'
    g.font = '700 46px "Barlow Condensed", sans-serif'
    g.fillText('SKI & SNOWBOARD LESSONS', 256, 44, 450)
    g.fillStyle = '#ffcf73'
    g.font = '700 50px "Barlow Condensed", sans-serif'
    g.fillText('MEET AT CIT ROC', 256, 134, 440)
    g.fillStyle = '#e6eef8'
    g.font = '700 34px "Barlow Condensed", sans-serif'
    g.fillText('OFFICE · PIAZZA FRAITEVE 5/P', 256, 198, 440)
  })
  }
  paint()
  const atlas = new T.CanvasTexture(c)
  atlas.colorSpace = T.SRGBColorSpace
  atlas.anisotropy = 4
  return releaseAfterUpload(atlas, (tex) => {
    paint()
    tex.needsUpdate = true
  })
}

// One draw for all shop glazing plus at most two batched static draws for the
// two Sestriere partner facades (physical timber/brass props + illuminated signs).
export function shopfronts(bays = [], decor) {
  const positions = [],
    indices = [],
    coords = []
  const signPositions = [],
    signIndices = [],
    signCoords = []
  const props = new Batch()
  let hasPartnerFixtures = false

  function addSignQuad(x, y, z, angle, u, v, d, w, h, col, row) {
    const k = signPositions.length / 3,
      a = Math.cos(angle),
      s = Math.sin(angle)
    for (const [i, j] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      const off = u + (i - 0.5) * w
      signPositions.push(x + off * a + s * d, y + v + (j - 0.5) * h, z - off * s + a * d)
      signCoords.push((col + 0.008 + i * 0.984) / SIGN_COLS, 1 - (row + 0.014 + (1 - j) * 0.972) / SIGN_ROWS)
    }
    signIndices.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }

  function addPartnerShowcase(x, y, z, angle, u, w, partner) {
    hasPartnerFixtures = true
    const a = Math.cos(angle),
      s = Math.sin(angle)
    const box = (color, lu, lv, ld, bw, bh, bd, rx = 0, ry = 0, rz = 0) =>
      props.box(
        color,
        x + (u + lu) * a + s * ld,
        y + lv,
        z - (u + lu) * s + a * ld,
        bw,
        bh,
        bd,
        rx,
        angle + ry,
        rz,
      )
    const walnut = 0x5c341f,
      oak = 0xb87d4b,
      brass = 0xe0ac58,
      iron = 0x282b33,
      snow = 0xf5f8ff

    // Grounded fascia signboard crowning the showcase transom, safely clear of
    // the awning hem (>= 2.88 m) and strictly within the facade trim depth.
    const signW = Math.min(w - 0.14, 2.74)
    const signRow = partner === 'surf' ? 0 : 1
    box(walnut, 0, 2.52, 0.255, signW + 0.16, 0.44, 0.11)
    box(brass, 0, 2.52, 0.312, signW + 0.06, 0.38, 0.025)
    box(walnut, 0, 2.755, 0.275, signW + 0.22, 0.045, 0.16)
    box(snow, 0, 2.79, 0.28, signW + 0.2, 0.036, 0.15)
    addSignQuad(x, y, z, angle, u, 2.52, 0.332, signW, 0.34, 0, signRow)

    if (partner === 'surf') {
      // Compact sill-seated snowboard display cradle on the outer side of the
      // showcase bay (d <= 0.48 m, well clear of pedestrians & door portal).
      const rx = -w * 0.27
      box(walnut, rx, 0.41, 0.37, 0.92, 0.11, 0.16)
      box(oak, rx, 0.47, 0.37, 0.94, 0.035, 0.17)
      box(iron, rx, 1.32, 0.34, 0.86, 0.045, 0.11)
      box(brass, rx, 1.32, 0.405, 0.88, 0.026, 0.026)
      // Stand the actual rideable Meshy decks up on their tails.
      for (const [key, dx, scale, lean] of [
        ['snowboard', -0.203, 0.943, 0.09],
        ['freestyle', 0.203, 0.9, -0.052],
      ]) {
        const off = u + rx + dx
        decor?.add(
          key,
          x + off * a + s * 0.403,
          y + 0.49 + 0.84 * scale,
          z - off * s + a * 0.403,
          angle,
          scale,
          Math.PI / 2,
          lean,
        )
      }
      // Framed rental & workshop street plaque on the door-side pilaster.
      const px = w * 0.26
      box(walnut, px, 1.42, 0.285, 0.94, 0.52, 0.07)
      box(brass, px, 1.42, 0.324, 0.86, 0.45, 0.02)
      addSignQuad(x, y, z, angle, u + px, 1.42, 0.34, 0.82, 0.41, 1, 0)
    } else {
      // Preskige: sill-mounted alpine slalom gate poles & staggered flags on
      // the outer side + framed "Meet at Cit Roc" notice vitrine toward the door.
      const fx = -w * 0.3
      box(walnut, fx, 0.42, 0.36, 0.92, 0.12, 0.16)
      box(iron, fx, 0.49, 0.36, 0.82, 0.035, 0.12)
      for (const [off, col, tilt, flagY, flagX, flagD] of [
        [-0.22, 0xc4372c, -0.06, 1.86, -0.04, 0.41],
        [0.22, 0x1e569c, 0.06, 1.54, 0.04, 0.43],
      ]) {
        box(col, fx + off, 1.32, 0.38, 0.038, 1.66, 0.038, 0, 0, tilt)
        box(0xf8f1e0, fx + off + tilt * 0.78, 2.13, 0.38, 0.046, 0.09, 0.046, 0, 0, tilt)
        box(col, fx + flagX, flagY, flagD, 0.38, 0.26, 0.016, 0, 0, tilt * 0.25)
        box(brass, fx + flagX, flagY, flagD + 0.011, 0.38, 0.048, 0.006, 0, 0, tilt * 0.25)
      }
      const px = w * 0.23
      box(walnut, px, 1.42, 0.285, 1.06, 0.56, 0.075)
      box(brass, px, 1.42, 0.326, 0.98, 0.49, 0.02)
      addSignQuad(x, y, z, angle, u + px, 1.42, 0.342, 0.94, 0.45, 1, 1)
    }
  }

  function add(x, y, z, angle, u, w, tile) {
    const k = positions.length / 3,
      a = Math.cos(angle),
      s = Math.sin(angle)
    const bayX = x + u * a,
      bayZ = z - u * s
    bays.push([bayX + s * 1.05, bayZ + a * 1.05])
    const partner = matchShopfrontBay(bayX, bayZ, angle)
    const isDoor = partner ? Math.hypot(partner.wall[0] - bayX, partner.wall[1] - bayZ) < 0.1 : tile < 3
    const square =
      Math.abs(angle + 0.944629) < 0.001 && Math.abs(bayX + 76.53) < 10 && Math.abs(bayZ - 183.33) < 16
    const arcade =
      (bayX > 50 && bayX < 205 && Math.abs(angle - 0.97) < 0.03) ||
      (bayX < -20 && bayX > -139 && bayZ > 153 && bayZ < 322)
    const index = Math.abs(Math.round(bayX * 0.217 - bayZ * 0.096))
    const mappedTile =
      square && Math.abs(bayZ - 186.48) < 4
        ? Math.abs(bayZ - 186.48) < 1
          ? 16
          : 17
        : square && bayZ < 179
          ? bayZ < 175
            ? 18
            : 19
          : partner
            ? partner.partner === 'surf'
              ? isDoor
                ? 13
                : 12
              : isDoor
                ? 15
                : 14
            : arcade && tile >= 3 && index % 5 < 3
              ? 20 + (index % 4)
              : tile
    for (const [i, j] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      const off = u + (i - 0.5) * w
      positions.push(x + off * a + s * 0.238, y + 0.3 + j * 2.06, z - off * s + a * 0.238)
      coords.push(
        ((mappedTile % ATLAS_COLS) + 0.008 + i * 0.984) / ATLAS_COLS,
        1 - (Math.floor(mappedTile / ATLAS_COLS) + 0.012 + (1 - j) * 0.976) / ATLAS_ROWS,
      )
    }
    indices.push(k, k + 1, k + 2, k, k + 2, k + 3)
    if (partner && !isDoor) addPartnerShowcase(x, y, z, angle, u, w, partner.partner)
  }

  function finish(scene) {
    const holder = group(scene)
    const geom = new T.BufferGeometry()
    geom.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geom.setAttribute('uv', new T.Float32BufferAttribute(coords, 2))
    geom.setIndex(indices)
    geom.computeVertexNormals()
    const mat = new T.MeshBasicNodeMaterial()
    const { sky, fresnel } = glassView()
    const shop = texture(displays(), uv()).rgb
    // A thinner silver coating at street level preserves the merchandise.
    const top = uv().y.mul(ATLAS_ROWS).fract()
    const reveal = top.smoothstep(0.78, 1).mul(-0.36).add(1)
    mat.colorNode = shop
      .mul(vec3(1.04, 0.982, 0.92))
      .mul(darkness.mul(0.52).add(0.64))
      .mul(reveal)
      .add(sky.mul(fresnel.mul(0.54).add(0.2)).mul(reveal))
    const windows = mesh(geom, mat, holder)
    windows.castShadow = windows.receiveShadow = false

    if (hasPartnerFixtures) {
      const detail = mesh(props.geom(), clad(attribute('color', 'vec3'), wallUV().div(1.47), 0, 0.6), holder)
      detail.castShadow = detail.receiveShadow = true
      const signGeom = new T.BufferGeometry()
      signGeom.setAttribute('position', new T.Float32BufferAttribute(signPositions, 3))
      signGeom.setAttribute('uv', new T.Float32BufferAttribute(signCoords, 2))
      signGeom.setIndex(signIndices)
      signGeom.computeVertexNormals()
      const signMat = new T.MeshBasicNodeMaterial()
      signMat.colorNode = texture(partnerSignAtlas(), uv()).rgb.mul(darkness.mul(0.14).add(0.84))
      const signs = mesh(signGeom, signMat, holder)
      signs.castShadow = signs.receiveShadow = false
    }
    return holder
  }
  return { add, finish }
}
