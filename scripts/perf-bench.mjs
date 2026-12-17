#!/usr/bin/env node
/**
 * Via Lattea — Repeatable Performance, Memory & Visual-Parity Benchmark Harness
 *
 * Usage:
 *   node scripts/perf-bench.mjs [options]
 *
 * Options:
 *   --out <dir>         Output directory for baseline.json + PNG screenshots
 *                       (default: /tmp/via-lattea-perf-baseline)
 *   --compare <dir>     Compare current run against a saved baseline directory
 *                       (prints exact perf deltas + pixel-diff metrics + diff PNGs)
 *   --profiles <list>   Comma-separated profiles to run
 *                       (default: desktop,mobile-portrait,mobile-landscape,mobile-landscape-webgl)
 *   --views <list>      Comma-separated subset of views to run
 *                       (default: all 7 views)
 *   --quality <tier>    Pin graphics quality: High | Balanced | Performance | default
 *                       (default: High — measures desktop-grade visual parity on every device)
 *   --frames <n>        Measured frames per view after warm-up (default: 90)
 *   --warmup <n>        Warm-up frames per view before sampling (default: 24)
 *   --build             Run `npm run build` before serving dist/
 *   --bare              Disable GPU draw-call hooks for pure bare frame-timing check
 *   --url <url>         Use an already-running server URL instead of serving dist/
 */

import { preview } from 'vite'
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')

// ---------------------------------------------------------------------------
// CLI argument parsing
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const opts = {
    out: '/tmp/via-lattea-perf-baseline',
    compare: null,
    profiles: ['desktop', 'mobile-portrait', 'mobile-landscape', 'mobile-landscape-webgl'],
    views: null,
    quality: 'High',
    frames: 60,
    warmup: 20,
    build: false,
    bare: false,
    url: null,
  }
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--out') opts.out = path.resolve(argv[++i])
    else if (a === '--compare') opts.compare = path.resolve(argv[++i])
    else if (a === '--profiles') opts.profiles = argv[++i].split(',').map((s) => s.trim()).filter(Boolean)
    else if (a === '--views') opts.views = argv[++i].split(',').map((s) => s.trim()).filter(Boolean)
    else if (a === '--quality') opts.quality = argv[++i]
    else if (a === '--frames') opts.frames = Math.max(15, Number(argv[++i]) || 90)
    else if (a === '--warmup') opts.warmup = Math.max(0, Number(argv[++i]) || 24)
    else if (a === '--build') opts.build = true
    else if (a === '--bare') opts.bare = true
    else if (a === '--url') opts.url = argv[++i]
    else if (a === '--help' || a === '-h') {
      console.log('Usage: node scripts/perf-bench.mjs [--out dir] [--compare dir] [--profiles list] [--views list] [--quality High|Balanced|Performance|default] [--frames 90] [--warmup 24] [--build] [--bare]')
      process.exit(0)
    } else {
      throw new Error(`Unknown argument: ${a}`)
    }
  }
  return opts
}

// ---------------------------------------------------------------------------
// Device profiles
// ---------------------------------------------------------------------------
const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Mobile/15E148 Safari/604.1'

const PROFILES = {
  desktop: {
    id: 'desktop',
    label: 'Desktop (1280×720 DPR 1, WebGPU)',
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false,
    userAgent: undefined,
    cpuThrottle: 1,
    query: '',
  },
  'mobile-portrait': {
    id: 'mobile-portrait',
    label: 'Mobile Portrait (390×844 DPR 3, 4× CPU, WebGPU)',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent: MOBILE_UA,
    cpuThrottle: 4,
    query: '',
  },
  'mobile-landscape': {
    id: 'mobile-landscape',
    label: 'Mobile Landscape (844×390 DPR 2, 4× CPU, WebGPU)',
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent: MOBILE_UA,
    cpuThrottle: 4,
    query: '',
  },
  'mobile-landscape-webgl': {
    id: 'mobile-landscape-webgl',
    label: 'Mobile Landscape WebGL2 (844×390 DPR 2, 4× CPU, WebGL 2)',
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent: MOBILE_UA,
    cpuThrottle: 4,
    query: '?webgl',
  },
  'desktop-webgl': {
    id: 'desktop-webgl',
    label: 'Desktop WebGL2 (1280×720 DPR 1, WebGL 2)',
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false,
    userAgent: undefined,
    cpuThrottle: 1,
    query: '?webgl',
  },
}

// ---------------------------------------------------------------------------
// Pure-Node PNG decoder / encoder + pixel diffing (zero extra npm deps)
// ---------------------------------------------------------------------------
const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

function paethPredictor(a, b, c) {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  if (pa <= pb && pa <= pc) return a
  return pb <= pc ? b : c
}

function decodePng(buf) {
  if (!buf.subarray(0, 8).equals(PNG_SIG)) throw new Error('Invalid PNG signature')
  let offset = 8
  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = 0
  const idats = []
  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset)
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii')
    const data = buf.subarray(offset + 8, offset + 8 + length)
    offset += 12 + length
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
      const interlace = data[12]
      if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6) || interlace !== 0) {
        throw new Error(`Unsupported PNG format: depth=${bitDepth} color=${colorType} interlace=${interlace}`)
      }
    } else if (type === 'IDAT') {
      idats.push(data)
    } else if (type === 'IEND') {
      break
    }
  }
  const bpp = colorType === 6 ? 4 : 3
  const stride = width * bpp
  const raw = zlib.inflateSync(Buffer.concat(idats))
  const pixels = new Uint8Array(width * height * 4)
  const prev = new Uint8Array(stride)
  const curr = new Uint8Array(stride)
  let inPos = 0
  for (let y = 0; y < height; y++) {
    const filter = raw[inPos++]
    for (let i = 0; i < stride; i++) {
      const x = raw[inPos++]
      const a = i >= bpp ? curr[i - bpp] : 0
      const b = prev[i]
      const c = i >= bpp ? prev[i - bpp] : 0
      let v = x
      if (filter === 1) v = (x + a) & 255
      else if (filter === 2) v = (x + b) & 255
      else if (filter === 3) v = (x + ((a + b) >> 1)) & 255
      else if (filter === 4) v = (x + paethPredictor(a, b, c)) & 255
      curr[i] = v
    }
    const rowOut = y * width * 4
    if (bpp === 4) {
      pixels.set(curr, rowOut)
    } else {
      for (let x = 0; x < width; x++) {
        const s = x * 3
        const d = rowOut + x * 4
        pixels[d] = curr[s]
        pixels[d + 1] = curr[s + 1]
        pixels[d + 2] = curr[s + 2]
        pixels[d + 3] = 255
      }
    }
    prev.set(curr)
  }
  return { width, height, data: pixels }
}

const CRC_TABLE = new Uint32Array(256)
for (let n = 0; n < 256; n++) {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  CRC_TABLE[n] = c >>> 0
}
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const head = Buffer.from(type, 'ascii')
  const body = Buffer.concat([head, data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([len, body, crc])
}
function encodePngRGBA(width, height, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1)
  }
  const compressed = zlib.deflateSync(raw, { level: 6 })
  return Buffer.concat([PNG_SIG, pngChunk('IHDR', ihdr), pngChunk('IDAT', compressed), pngChunk('IEND', Buffer.alloc(0))])
}

function analyzePngPixels(buf) {
  const { width, height, data } = decodePng(buf)
  const count = width * height
  let sumLuma = 0
  let sumSq = 0
  let nonBlack = 0
  for (let i = 0; i < data.length; i += 4) {
    const l = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
    sumLuma += l
    sumSq += l * l
    if (data[i] > 4 || data[i + 1] > 4 || data[i + 2] > 4) nonBlack++
  }
  const meanLuma = sumLuma / count
  const stdLuma = Math.sqrt(Math.max(0, sumSq / count - meanLuma * meanLuma))
  const sha256 = createHash('sha256').update(buf).digest('hex').slice(0, 12)
  return {
    width,
    height,
    bytes: buf.length,
    sha256,
    meanLuma: +meanLuma.toFixed(2),
    stdLuma: +stdLuma.toFixed(2),
    nonBlackPct: +((100 * nonBlack) / count).toFixed(2),
    isBlank: meanLuma < 2.0 || stdLuma < 1.0,
  }
}

async function diffPngFiles(basePath, curPath, diffOutPath) {
  const [aBuf, bBuf] = await Promise.all([readFile(basePath), readFile(curPath)])
  const a = decodePng(aBuf)
  const b = decodePng(bBuf)
  if (a.width !== b.width || a.height !== b.height) {
    return {
      dimensionsMatch: false,
      baseDims: [a.width, a.height],
      curDims: [b.width, b.height],
    }
  }
  const pxCount = a.width * a.height
  const diffImg = diffOutPath ? new Uint8Array(pxCount * 4) : null
  let sumAbs = 0
  let sumSq = 0
  let over2 = 0
  let over10 = 0
  let over25 = 0
  let maxDiff = 0
  for (let i = 0; i < pxCount; i++) {
    const o = i * 4
    const dr = Math.abs(a.data[o] - b.data[o])
    const dg = Math.abs(a.data[o + 1] - b.data[o + 1])
    const db = Math.abs(a.data[o + 2] - b.data[o + 2])
    sumAbs += dr + dg + db
    sumSq += dr * dr + dg * dg + db * db
    const m = dr > dg ? (dr > db ? dr : db) : dg > db ? dg : db
    if (m > maxDiff) maxDiff = m
    if (m > 2) over2++
    if (m > 10) over10++
    if (m > 25) over25++
    if (diffImg) {
      if (m > 2) {
        const boost = Math.min(255, m * 5)
        diffImg[o] = boost
        diffImg[o + 1] = Math.min(255, Math.floor(boost * 0.25))
        diffImg[o + 2] = 255 - Math.floor(boost * 0.5)
      } else {
        const gray = Math.floor((b.data[o] + b.data[o + 1] + b.data[o + 2]) / 9)
        diffImg[o] = gray
        diffImg[o + 1] = gray
        diffImg[o + 2] = gray
      }
      diffImg[o + 3] = 255
    }
  }
  const mae = sumAbs / (pxCount * 3)
  const mse = sumSq / (pxCount * 3)
  const rmse = Math.sqrt(mse)
  const psnr = mse === 0 ? 999 : 10 * Math.log10((255 * 255) / mse)
  if (diffImg && diffOutPath && over2 > 0) {
    await mkdir(path.dirname(diffOutPath), { recursive: true })
    await writeFile(diffOutPath, encodePngRGBA(a.width, a.height, diffImg))
  }
  return {
    dimensionsMatch: true,
    width: a.width,
    height: a.height,
    mae: +mae.toFixed(3),
    rmse: +rmse.toFixed(3),
    psnr: psnr >= 999 ? Infinity : +psnr.toFixed(2),
    diffPctOver2: +((100 * over2) / pxCount).toFixed(3),
    diffPctOver10: +((100 * over10) / pxCount).toFixed(3),
    diffPctOver25: +((100 * over25) / pxCount).toFixed(3),
    maxChannelDiff: maxDiff,
  }
}

// ---------------------------------------------------------------------------
// Statistics helpers
// ---------------------------------------------------------------------------
function quantile(sorted, q) {
  if (!sorted.length) return 0
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1))))
  return sorted[idx]
}

function summarizeSeries(values) {
  if (!values.length) return { count: 0, mean: 0, p50: 0, p95: 0, p99: 0, max: 0, min: 0 }
  const sorted = [...values].sort((a, b) => a - b)
  let sum = 0
  for (const v of sorted) sum += v
  return {
    count: sorted.length,
    mean: +(sum / sorted.length).toFixed(3),
    min: +sorted[0].toFixed(3),
    p50: +quantile(sorted, 0.5).toFixed(3),
    p95: +quantile(sorted, 0.95).toFixed(3),
    p99: +quantile(sorted, 0.99).toFixed(3),
    max: +sorted[sorted.length - 1].toFixed(3),
  }
}

// ---------------------------------------------------------------------------
// In-page telemetry & GPU instrumentation script (zero edits to src/)
// ---------------------------------------------------------------------------
function makeInitScript({ bare, quality }) {
  return `(() => {
    const BARE = ${JSON.stringify(bare)};
    const QUALITY = ${JSON.stringify(quality)};
    // Capture un-overridden default before pinning settings
    const coarsePointer = typeof matchMedia === 'function' ? matchMedia('(pointer:coarse)').matches : false;
    const defaultQualityOnDevice = 'High';

    if (QUALITY && QUALITY !== 'default') {
      try {
        localStorage.setItem('viaSettings', JSON.stringify({
          quality: QUALITY,
          clockRate: '0',
          weather: 'Live',
          camera: 'Chase',
          music: 'On',
          voices: 'On',
          audio: true,
        }));
      } catch {}
    } else {
      try {
        localStorage.setItem('viaSettings', JSON.stringify({
          clockRate: '0',
          weather: 'Live',
          camera: 'Chase',
          music: 'On',
          voices: 'On',
          audio: true,
        }));
      } catch {}
    }

    const perf = (window.__viaPerf = {
      defaultQualityOnDevice,
      coarsePointer,
      bare: BARE,
      backendHook: 'none',
      firstCanvasFrameTime: null,
      playableMarkTime: null,
      // Cumulative resource counters
      gpu: {
        liveTextures: 0,
        liveTextureBytes: 0,
        peakTextureBytes: 0,
        totalTexturesCreated: 0,
        liveBuffers: 0,
        liveBufferBytes: 0,
        peakBufferBytes: 0,
        totalBuffersCreated: 0,
        shadersCompiled: 0,
        pipelinesCompiled: 0,
        lateShadersCompiled: 0,
        latePipelinesCompiled: 0,
        renderTargetsCreated: 0,
        largestTextures: [],
      },
      // Current-frame scratch counters (zero allocation per draw)
      cur: {
        drawCalls: 0,
        depthDrawCalls: 0,
        colorDrawCalls: 0,
        instancedDraws: 0,
        instances: 0,
        triangles: 0,
        depthTriangles: 0,
        colorTriangles: 0,
        lines: 0,
        points: 0,
        renderPasses: 0,
        depthPasses: 0,
        colorPasses: 0,
        pipelineSwitches: 0,
        framebufferSwitches: 0,
        bufferWrites: 0,
        bufferWriteBytes: 0,
        textureWrites: 0,
        textureWriteBytes: 0,
        externalImageCopies: 0,
        submits: 0,
        compiles: 0,
      },
      // Sampling state
      sampling: false,
      samples: [],
      longTasksAll: [],
      longTasksWindow: [],
      totalRafTicks: 0,
      glContexts: [],
    });

    // Long task observer
    try {
      const obs = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const item = {
            startTime: +entry.startTime.toFixed(1),
            duration: +entry.duration.toFixed(1),
          };
          perf.longTasksAll.push(item);
          if (perf.sampling) perf.longTasksWindow.push(item);
        }
      });
      obs.observe({ type: 'longtask', buffered: true });
    } catch {}

    // Helper: estimate WebGPU texture bytes
    function gpuFormatBpp(fmt) {
      if (!fmt) return 4;
      if (fmt === 'r8unorm' || fmt === 'r8snorm' || fmt === 'r8uint' || fmt === 'r8sint' || fmt === 'stencil8') return 1;
      if (fmt === 'r16uint' || fmt === 'r16sint' || fmt === 'r16float' || fmt.startsWith('rg8') || fmt === 'depth16unorm') return 2;
      if (fmt.startsWith('rgba16') || fmt.startsWith('rg32') || fmt === 'depth32float-stencil8') return 8;
      if (fmt.startsWith('rgba32')) return 16;
      if (fmt.startsWith('bc1') || fmt.startsWith('bc4') || fmt.startsWith('etc2-rgb8') || fmt.startsWith('eac-r11')) return 0.5;
      if (fmt.startsWith('bc') || fmt.startsWith('etc2') || fmt.startsWith('eac') || fmt.startsWith('astc-4x4')) return 1;
      return 4;
    }

    function mipChainPixels(w, h, mips) {
      let total = 0;
      let cw = Math.max(1, w | 0);
      let ch = Math.max(1, h | 0);
      const count = Math.max(1, mips | 0);
      for (let i = 0; i < count; i++) {
        total += cw * ch;
        if (cw === 1 && ch === 1) break;
        cw = Math.max(1, cw >> 1);
        ch = Math.max(1, ch >> 1);
      }
      return total;
    }

    function recordLargestTexture(label, w, h, layers, mips, samples, format, bytes) {
      if (bytes < 256 * 1024) return;
      perf.gpu.largestTextures.push({ label: label || '', w, h, layers, mips, samples, format: String(format), bytes });
      if (perf.gpu.largestTextures.length > 240) {
        perf.gpu.largestTextures.sort((a, b) => b.bytes - a.bytes);
        perf.gpu.largestTextures.length = 80;
      }
    }

    function resetCur() {
      const c = perf.cur;
      c.drawCalls = 0;
      c.depthDrawCalls = 0;
      c.colorDrawCalls = 0;
      c.instancedDraws = 0;
      c.instances = 0;
      c.triangles = 0;
      c.depthTriangles = 0;
      c.colorTriangles = 0;
      c.lines = 0;
      c.points = 0;
      c.renderPasses = 0;
      c.depthPasses = 0;
      c.colorPasses = 0;
      c.pipelineSwitches = 0;
      c.framebufferSwitches = 0;
      c.bufferWrites = 0;
      c.bufferWriteBytes = 0;
      c.textureWrites = 0;
      c.textureWriteBytes = 0;
      c.externalImageCopies = 0;
      c.submits = 0;
      c.compiles = 0;
    }

    function markFirstFrame() {
      if (perf.firstCanvasFrameTime === null) {
        const canvas = document.getElementById('game');
        if (canvas && canvas.width > 0 && canvas.height > 0) {
          perf.firstCanvasFrameTime = performance.now();
        }
      }
    }

    // ---------------------------------------------------------------------
    // Hook WebGPU (zero allocations inside hot draw path)
    // ---------------------------------------------------------------------
    if (!BARE && typeof GPUDevice !== 'undefined') {
      const texBytesMap = new WeakMap();
      const texLabelMap = new WeakMap();
      const viewLabelMap = new WeakMap();
      const bufBytesMap = new WeakMap();
      const pipeTopoMap = new WeakMap();
      const passIsDepth = new WeakMap();
      const passTopo = new WeakMap();
      const passLastPipe = new WeakMap();

      const origCreateTex = GPUDevice.prototype.createTexture;
      GPUDevice.prototype.createTexture = function (desc) {
        const tex = origCreateTex.call(this, desc);
        perf.backendHook = 'WebGPU';
        if (desc && desc.label) texLabelMap.set(tex, String(desc.label));
        if (desc && desc.size) {
          let w = 1, h = 1, d = 1;
          if (Array.isArray(desc.size)) {
            w = desc.size[0] || 1;
            h = desc.size[1] || 1;
            d = desc.size[2] || 1;
          } else {
            w = desc.size.width || 1;
            h = desc.size.height || 1;
            d = desc.size.depthOrArrayLayers || 1;
          }
          const mips = desc.mipLevelCount || 1;
          const samples = desc.sampleCount || 1;
          const bpp = gpuFormatBpp(desc.format);
          const bytes = Math.round(mipChainPixels(w, h, mips) * d * samples * bpp);
          texBytesMap.set(tex, bytes);
          perf.gpu.liveTextures++;
          perf.gpu.totalTexturesCreated++;
          perf.gpu.liveTextureBytes += bytes;
          if (perf.gpu.liveTextureBytes > perf.gpu.peakTextureBytes) {
            perf.gpu.peakTextureBytes = perf.gpu.liveTextureBytes;
          }
          if ((desc.usage & 16) !== 0) perf.gpu.renderTargetsCreated++;
          recordLargestTexture(desc.label, w, h, d, mips, samples, desc.format, bytes);
        }
        return tex;
      };

      const origCreateView = GPUTexture.prototype.createView;
      GPUTexture.prototype.createView = function (desc) {
        const view = origCreateView.call(this, desc);
        const lbl = (desc && desc.label) || texLabelMap.get(this) || '';
        if (lbl) viewLabelMap.set(view, lbl);
        return view;
      };

      const origTexDestroy = GPUTexture.prototype.destroy;
      GPUTexture.prototype.destroy = function () {
        const bytes = texBytesMap.get(this);
        if (bytes !== undefined) {
          texBytesMap.delete(this);
          perf.gpu.liveTextures = Math.max(0, perf.gpu.liveTextures - 1);
          perf.gpu.liveTextureBytes = Math.max(0, perf.gpu.liveTextureBytes - bytes);
        }
        return origTexDestroy.call(this);
      };

      const origCreateBuf = GPUDevice.prototype.createBuffer;
      GPUDevice.prototype.createBuffer = function (desc) {
        const buf = origCreateBuf.call(this, desc);
        if (desc && typeof desc.size === 'number') {
          bufBytesMap.set(buf, desc.size);
          perf.gpu.liveBuffers++;
          perf.gpu.totalBuffersCreated++;
          perf.gpu.liveBufferBytes += desc.size;
          if (perf.gpu.liveBufferBytes > perf.gpu.peakBufferBytes) {
            perf.gpu.peakBufferBytes = perf.gpu.liveBufferBytes;
          }
        }
        return buf;
      };

      const origBufDestroy = GPUBuffer.prototype.destroy;
      GPUBuffer.prototype.destroy = function () {
        const bytes = bufBytesMap.get(this);
        if (bytes !== undefined) {
          bufBytesMap.delete(this);
          perf.gpu.liveBuffers = Math.max(0, perf.gpu.liveBuffers - 1);
          perf.gpu.liveBufferBytes = Math.max(0, perf.gpu.liveBufferBytes - bytes);
        }
        return origBufDestroy.call(this);
      };

      const origShader = GPUDevice.prototype.createShaderModule;
      GPUDevice.prototype.createShaderModule = function (desc) {
        perf.gpu.shadersCompiled++;
        perf.cur.compiles++;
        if (perf.playableMarkTime !== null) perf.gpu.lateShadersCompiled++;
        return origShader.call(this, desc);
      };

      const origPipe = GPUDevice.prototype.createRenderPipeline;
      GPUDevice.prototype.createRenderPipeline = function (desc) {
        perf.gpu.pipelinesCompiled++;
        perf.cur.compiles++;
        if (perf.playableMarkTime !== null) perf.gpu.latePipelinesCompiled++;
        const p = origPipe.call(this, desc);
        pipeTopoMap.set(p, (desc && desc.primitive && desc.primitive.topology) || 'triangle-list');
        return p;
      };

      const origPipeAsync = GPUDevice.prototype.createRenderPipelineAsync;
      if (origPipeAsync) {
        GPUDevice.prototype.createRenderPipelineAsync = function (desc) {
          perf.gpu.pipelinesCompiled++;
          perf.cur.compiles++;
          if (perf.playableMarkTime !== null) perf.gpu.latePipelinesCompiled++;
          const topo = (desc && desc.primitive && desc.primitive.topology) || 'triangle-list';
          return origPipeAsync.call(this, desc).then((p) => {
            pipeTopoMap.set(p, topo);
            return p;
          });
        };
      }

      const origBeginPass = GPUCommandEncoder.prototype.beginRenderPass;
      GPUCommandEncoder.prototype.beginRenderPass = function (desc) {
        const pass = origBeginPass.call(this, desc);
        let depthOnly = !desc || !desc.colorAttachments || desc.colorAttachments.length === 0;
        if (!depthOnly && desc) {
          if (desc.label && /shadow/i.test(desc.label)) depthOnly = true;
          else if (desc.depthStencilAttachment && desc.depthStencilAttachment.view) {
            const dLbl = viewLabelMap.get(desc.depthStencilAttachment.view) || '';
            if (/shadow/i.test(dLbl)) depthOnly = true;
          }
          if (!depthOnly && desc.colorAttachments && desc.colorAttachments[0] && desc.colorAttachments[0].view) {
            const cLbl = viewLabelMap.get(desc.colorAttachments[0].view) || '';
            if (/shadow/i.test(cLbl)) depthOnly = true;
          }
        }
        passIsDepth.set(pass, depthOnly);
        passTopo.set(pass, 'triangle-list');
        perf.cur.renderPasses++;
        if (depthOnly) perf.cur.depthPasses++;
        else perf.cur.colorPasses++;
        return pass;
      };

      const origSetPipe = GPURenderPassEncoder.prototype.setPipeline;
      GPURenderPassEncoder.prototype.setPipeline = function (pipe) {
        if (passLastPipe.get(this) !== pipe) {
          passLastPipe.set(this, pipe);
          perf.cur.pipelineSwitches++;
        }
        passTopo.set(this, pipeTopoMap.get(pipe) || 'triangle-list');
        return origSetPipe.call(this, pipe);
      };

      function countGpuDraw(pass, count, instanceCount) {
        const inst = instanceCount === undefined ? 1 : instanceCount;
        const c = perf.cur;
        c.drawCalls++;
        if (inst > 1) c.instancedDraws++;
        c.instances += inst;
        const depthOnly = passIsDepth.get(pass) === true;
        if (depthOnly) c.depthDrawCalls++;
        else c.colorDrawCalls++;
        const topo = passTopo.get(pass) || 'triangle-list';
        let tris = 0;
        if (topo === 'triangle-list') tris = ((count / 3) | 0) * inst;
        else if (topo === 'triangle-strip') tris = count >= 3 ? (count - 2) * inst : 0;
        else if (topo === 'line-list') c.lines += ((count / 2) | 0) * inst;
        else if (topo === 'line-strip') c.lines += count >= 2 ? (count - 1) * inst : 0;
        else if (topo === 'point-list') c.points += count * inst;
        if (tris > 0) {
          c.triangles += tris;
          if (depthOnly) c.depthTriangles += tris;
          else c.colorTriangles += tris;
        }
      }

      const origDraw = GPURenderPassEncoder.prototype.draw;
      GPURenderPassEncoder.prototype.draw = function (vc, ic, fv, fi) {
        countGpuDraw(this, vc, ic);
        return origDraw.call(this, vc, ic, fv, fi);
      };

      const origDrawIdx = GPURenderPassEncoder.prototype.drawIndexed;
      GPURenderPassEncoder.prototype.drawIndexed = function (ic, inst, fi, bv, finst) {
        countGpuDraw(this, ic, inst);
        return origDrawIdx.call(this, ic, inst, fi, bv, finst);
      };

      const origWriteBuf = GPUQueue.prototype.writeBuffer;
      GPUQueue.prototype.writeBuffer = function (buf, bufOff, data, dataOff, size) {
        perf.cur.bufferWrites++;
        let bytes = 0;
        if (typeof size === 'number') {
          bytes = ArrayBuffer.isView(data) ? size * (data.BYTES_PER_ELEMENT || 1) : size;
        } else if (data && typeof data.byteLength === 'number') {
          bytes = data.byteLength;
        }
        perf.cur.bufferWriteBytes += bytes;
        return origWriteBuf.call(this, buf, bufOff, data, dataOff, size);
      };

      const origWriteTex = GPUQueue.prototype.writeTexture;
      GPUQueue.prototype.writeTexture = function (dest, data, layout, size) {
        perf.cur.textureWrites++;
        if (data && typeof data.byteLength === 'number') perf.cur.textureWriteBytes += data.byteLength;
        return origWriteTex.call(this, dest, data, layout, size);
      };

      const origCopyExt = GPUQueue.prototype.copyExternalImageToTexture;
      if (origCopyExt) {
        GPUQueue.prototype.copyExternalImageToTexture = function (src, dst, copySize) {
          perf.cur.externalImageCopies++;
          return origCopyExt.call(this, src, dst, copySize);
        };
      }

      const origSubmit = GPUQueue.prototype.submit;
      GPUQueue.prototype.submit = function (cmdBufs) {
        perf.cur.submits++;
        markFirstFrame();
        return origSubmit.call(this, cmdBufs);
      };
    }

    // ---------------------------------------------------------------------
    // Hook WebGL 2 / WebGL 1 (zero allocations inside hot draw path)
    // ---------------------------------------------------------------------
    if (!BARE) {
      const glInternalBpp = (fmt) => {
        switch (fmt) {
          case 0x1903: case 0x8229: case 0x1906: case 0x1909: return 1; // RED, R8, ALPHA, LUMINANCE
          case 0x8227: case 0x822B: case 0x822D: case 0x81A5: case 0x190A: return 2; // RG, RG8, R16F, DEPTH16, LUMINANCE_ALPHA
          case 0x881A: case 0x8230: case 0x8CAD: return 8; // RGBA16F, RG32F, DEPTH32F_STENCIL8
          case 0x8814: return 16; // RGBA32F
          default: return 4; // RGBA8, SRGB8_ALPHA8, DEPTH24_STENCIL8, DEPTH32F, RGB8->4
        }
      };

      const hookWebGLProto = (proto) => {
        if (!proto || proto.__viaHooked) return;
        proto.__viaHooked = true;
        const ctxState = new WeakMap();
        const getState = (gl) => {
          let s = ctxState.get(gl);
          if (!s) {
            s = {
              curProgram: null,
              curFb: null,
              colorMaskOff: false,
              curViewportW: 0,
              curViewportH: 0,
              boundTex: Object.create(null),
              boundBuf: Object.create(null),
              boundRb: null,
              texBytes: new WeakMap(),
              bufBytes: new WeakMap(),
              rbBytes: new WeakMap(),
              fbIsDepth: new WeakMap(),
              fbHasDepth: new WeakMap(),
              fbDrawNone: new WeakMap(),
            };
            ctxState.set(gl, s);
            perf.glContexts.push(gl);
          }
          return s;
        };

        const countGlDraw = (gl, mode, count, inst) => {
          perf.backendHook = 'WebGL 2';
          markFirstFrame();
          const s = getState(gl);
          const c = perf.cur;
          c.drawCalls++;
          if (inst > 1) c.instancedDraws++;
          c.instances += inst;
          const depthOnly =
            s.curFb !== null &&
            (s.colorMaskOff ||
              s.fbIsDepth.get(s.curFb) === true ||
              s.fbDrawNone.get(s.curFb) === true ||
              (s.fbHasDepth.get(s.curFb) === true && s.curViewportW === 2048 && s.curViewportH === 2048));
          if (depthOnly) c.depthDrawCalls++;
          else c.colorDrawCalls++;
          let tris = 0;
          if (mode === 4) tris = ((count / 3) | 0) * inst; // TRIANGLES
          else if (mode === 5 || mode === 6) tris = count >= 3 ? (count - 2) * inst : 0; // STRIP/FAN
          else if (mode === 1) c.lines += ((count / 2) | 0) * inst;
          else if (mode === 2 || mode === 3) c.lines += count >= 2 ? (count - 1) * inst : 0;
          else if (mode === 0) c.points += count * inst;
          if (tris > 0) {
            c.triangles += tris;
            if (depthOnly) c.depthTriangles += tris;
            else c.colorTriangles += tris;
          }
        };

        const wrap = (name, fn) => {
          const orig = proto[name];
          if (typeof orig !== 'function') return;
          proto[name] = function (...args) {
            return fn.call(this, orig, args);
          };
        };

        wrap('drawElements', function (orig, args) {
          countGlDraw(this, args[0], args[1], 1);
          return orig.apply(this, args);
        });
        wrap('drawElementsInstanced', function (orig, args) {
          countGlDraw(this, args[0], args[1], args[4] || 1);
          return orig.apply(this, args);
        });
        wrap('drawArrays', function (orig, args) {
          countGlDraw(this, args[0], args[2], 1);
          return orig.apply(this, args);
        });
        wrap('drawArraysInstanced', function (orig, args) {
          countGlDraw(this, args[0], args[2], args[3] || 1);
          return orig.apply(this, args);
        });
        wrap('useProgram', function (orig, args) {
          const s = getState(this);
          if (s.curProgram !== args[0]) {
            s.curProgram = args[0];
            perf.cur.pipelineSwitches++;
          }
          return orig.apply(this, args);
        });
        wrap('bindFramebuffer', function (orig, args) {
          const s = getState(this);
          if (args[0] === 0x8d40 || args[0] === 0x8ca9) { // FRAMEBUFFER or DRAW_FRAMEBUFFER
            if (s.curFb !== args[1]) {
              s.curFb = args[1];
              perf.cur.framebufferSwitches++;
              perf.cur.renderPasses++;
              if (args[1] !== null && s.fbIsDepth.get(args[1]) === true) perf.cur.depthPasses++;
              else perf.cur.colorPasses++;
            }
          }
          return orig.apply(this, args);
        });
        wrap('colorMask', function (orig, args) {
          getState(this).colorMaskOff = !args[0] && !args[1] && !args[2] && !args[3];
          return orig.apply(this, args);
        });
        wrap('viewport', function (orig, args) {
          const s = getState(this);
          s.curViewportW = args[2] || 0;
          s.curViewportH = args[3] || 0;
          return orig.apply(this, args);
        });
        wrap('drawBuffers', function (orig, args) {
          const s = getState(this);
          if (s.curFb && Array.isArray(args[0])) {
            s.fbDrawNone.set(s.curFb, args[0].length === 0 || args[0].every((b) => b === 0));
          }
          return orig.apply(this, args);
        });
        wrap('framebufferTexture2D', function (orig, args) {
          const s = getState(this);
          if (s.curFb) {
            const att = args[1];
            if (att === 0x8d00 || att === 0x821a) { // DEPTH or DEPTH_STENCIL
              s.fbHasDepth.set(s.curFb, true);
              if (s.fbIsDepth.get(s.curFb) === undefined) s.fbIsDepth.set(s.curFb, true);
            } else if (att >= 0x8ce0 && att <= 0x8cef) { // COLOR_ATTACHMENT0..15
              s.fbIsDepth.set(s.curFb, false);
            }
          }
          return orig.apply(this, args);
        });
        wrap('framebufferRenderbuffer', function (orig, args) {
          const s = getState(this);
          if (s.curFb) {
            const att = args[1];
            if (att === 0x8d00 || att === 0x821a) {
              s.fbHasDepth.set(s.curFb, true);
              if (s.fbIsDepth.get(s.curFb) === undefined) s.fbIsDepth.set(s.curFb, true);
            } else if (att >= 0x8ce0 && att <= 0x8cef) {
              s.fbIsDepth.set(s.curFb, false);
            }
          }
          return orig.apply(this, args);
        });
        wrap('bindTexture', function (orig, args) {
          getState(this).boundTex[args[0]] = args[1];
          return orig.apply(this, args);
        });
        wrap('bindBuffer', function (orig, args) {
          getState(this).boundBuf[args[0]] = args[1];
          return orig.apply(this, args);
        });
        wrap('bindRenderbuffer', function (orig, args) {
          getState(this).boundRb = args[1];
          return orig.apply(this, args);
        });
        const updateTexBytes = (gl, tex, nextBytes, w, h, fmt, mips, samples) => {
          if (!tex) return;
          const s = getState(gl);
          const prev = s.texBytes.get(tex);
          if (prev === undefined) {
            perf.gpu.liveTextures++;
            perf.gpu.totalTexturesCreated++;
          } else {
            perf.gpu.liveTextureBytes = Math.max(0, perf.gpu.liveTextureBytes - prev);
          }
          s.texBytes.set(tex, nextBytes);
          perf.gpu.liveTextureBytes += nextBytes;
          if (perf.gpu.liveTextureBytes > perf.gpu.peakTextureBytes) {
            perf.gpu.peakTextureBytes = perf.gpu.liveTextureBytes;
          }
          if (w && h) recordLargestTexture('glTex', w, h, 1, mips || 1, samples || 1, '0x' + (fmt || 0).toString(16), nextBytes);
        };
        wrap('texStorage2D', function (orig, args) {
          const [target, levels, internalformat, width, height] = args;
          const tex = getState(this).boundTex[target];
          const bytes = mipChainPixels(width, height, levels) * glInternalBpp(internalformat);
          updateTexBytes(this, tex, bytes, width, height, internalformat, levels, 1);
          return orig.apply(this, args);
        });
        wrap('texImage2D', function (orig, args) {
          const target = args[0];
          const level = args[1];
          const internalformat = args[2];
          let w = 0, h = 0;
          if (args.length >= 9) {
            w = args[3];
            h = args[4];
          } else if (args[5]) {
            w = args[5].width || args[5].videoWidth || 0;
            h = args[5].height || args[5].videoHeight || 0;
          }
          const bpp = glInternalBpp(internalformat);
          const bytes = w * h * bpp;
          perf.cur.textureWrites++;
          perf.cur.textureWriteBytes += bytes;
          if (level === 0 && w > 0 && h > 0) {
            const bindTarget = target >= 0x8515 && target <= 0x851a ? 0x8513 : target;
            const tex = getState(this).boundTex[bindTarget];
            const mult = bindTarget === 0x8513 ? 6 : 1;
            updateTexBytes(this, tex, bytes * mult, w, h, internalformat, 1, 1);
          }
          return orig.apply(this, args);
        });
        wrap('compressedTexImage2D', function (orig, args) {
          const target = args[0];
          const level = args[1];
          const internalformat = args[2];
          const w = args[3] || 0;
          const h = args[4] || 0;
          const data = args[6];
          const bytes = data && typeof data.byteLength === 'number' ? data.byteLength : 0;
          perf.cur.textureWrites++;
          perf.cur.textureWriteBytes += bytes;
          if (bytes > 0) {
            const bindTarget = target >= 0x8515 && target <= 0x851a ? 0x8513 : target;
            const tex = getState(this).boundTex[bindTarget];
            if (tex) {
              const s = getState(this);
              const prev = s.texBytes.get(tex);
              const next = level === 0 || prev === undefined ? bytes : prev + bytes;
              if (prev === undefined) {
                perf.gpu.liveTextures++;
                perf.gpu.totalTexturesCreated++;
              } else {
                perf.gpu.liveTextureBytes = Math.max(0, perf.gpu.liveTextureBytes - prev);
              }
              s.texBytes.set(tex, next);
              perf.gpu.liveTextureBytes += next;
              if (perf.gpu.liveTextureBytes > perf.gpu.peakTextureBytes) {
                perf.gpu.peakTextureBytes = perf.gpu.liveTextureBytes;
              }
              if (level === 0 && w > 0 && h > 0) {
                recordLargestTexture('glCompTex', w, h, 1, 1, 1, '0x' + (internalformat || 0).toString(16), next);
              }
            }
          }
          return orig.apply(this, args);
        });
        wrap('compressedTexSubImage2D', function (orig, args) {
          const data = args[7];
          const bytes = data && typeof data.byteLength === 'number' ? data.byteLength : 0;
          perf.cur.textureWrites++;
          perf.cur.textureWriteBytes += bytes;
          return orig.apply(this, args);
        });
        wrap('generateMipmap', function (orig, args) {
          const tex = getState(this).boundTex[args[0]];
          if (tex) {
            const s = getState(this);
            const cur = s.texBytes.get(tex);
            if (cur && !tex.__viaMipCounted) {
              tex.__viaMipCounted = true;
              const extra = Math.round(cur / 3);
              s.texBytes.set(tex, cur + extra);
              perf.gpu.liveTextureBytes += extra;
              if (perf.gpu.liveTextureBytes > perf.gpu.peakTextureBytes) {
                perf.gpu.peakTextureBytes = perf.gpu.liveTextureBytes;
              }
            }
          }
          return orig.apply(this, args);
        });
        wrap('renderbufferStorage', function (orig, args) {
          const [, internalformat, width, height] = args;
          const rb = getState(this).boundRb;
          if (rb) {
            const bytes = width * height * glInternalBpp(internalformat);
            updateTexBytes(this, rb, bytes, width, height, internalformat, 1, 1);
          }
          return orig.apply(this, args);
        });
        wrap('renderbufferStorageMultisample', function (orig, args) {
          const [, samples, internalformat, width, height] = args;
          const rb = getState(this).boundRb;
          if (rb) {
            const bytes = width * height * Math.max(1, samples) * glInternalBpp(internalformat);
            updateTexBytes(this, rb, bytes, width, height, internalformat, 1, samples);
          }
          return orig.apply(this, args);
        });
        wrap('deleteTexture', function (orig, args) {
          const s = getState(this);
          const prev = args[0] && s.texBytes.get(args[0]);
          if (prev !== undefined) {
            s.texBytes.delete(args[0]);
            perf.gpu.liveTextures = Math.max(0, perf.gpu.liveTextures - 1);
            perf.gpu.liveTextureBytes = Math.max(0, perf.gpu.liveTextureBytes - prev);
          }
          return orig.apply(this, args);
        });
        wrap('deleteRenderbuffer', function (orig, args) {
          const s = getState(this);
          const prev = args[0] && s.texBytes.get(args[0]);
          if (prev !== undefined) {
            s.texBytes.delete(args[0]);
            perf.gpu.liveTextures = Math.max(0, perf.gpu.liveTextures - 1);
            perf.gpu.liveTextureBytes = Math.max(0, perf.gpu.liveTextureBytes - prev);
          }
          return orig.apply(this, args);
        });
        wrap('bufferData', function (orig, args) {
          const target = args[0];
          const src = args[1];
          const bytes = typeof src === 'number' ? src : src && typeof src.byteLength === 'number' ? src.byteLength : 0;
          perf.cur.bufferWrites++;
          perf.cur.bufferWriteBytes += bytes;
          const s = getState(this);
          const buf = s.boundBuf[target];
          if (buf) {
            const prev = s.bufBytes.get(buf);
            if (prev === undefined) {
              perf.gpu.liveBuffers++;
              perf.gpu.totalBuffersCreated++;
            } else {
              perf.gpu.liveBufferBytes = Math.max(0, perf.gpu.liveBufferBytes - prev);
            }
            s.bufBytes.set(buf, bytes);
            perf.gpu.liveBufferBytes += bytes;
            if (perf.gpu.liveBufferBytes > perf.gpu.peakBufferBytes) {
              perf.gpu.peakBufferBytes = perf.gpu.liveBufferBytes;
            }
          }
          return orig.apply(this, args);
        });
        wrap('bufferSubData', function (orig, args) {
          const src = args[2];
          let bytes = 0;
          if (args.length >= 5 && typeof args[4] === 'number' && args[4] > 0) {
            bytes = args[4] * (src && src.BYTES_PER_ELEMENT ? src.BYTES_PER_ELEMENT : 1);
          } else if (src && typeof src.byteLength === 'number') {
            bytes = src.byteLength;
          }
          perf.cur.bufferWrites++;
          perf.cur.bufferWriteBytes += bytes;
          return orig.apply(this, args);
        });
        wrap('deleteBuffer', function (orig, args) {
          const s = getState(this);
          const prev = args[0] && s.bufBytes.get(args[0]);
          if (prev !== undefined) {
            s.bufBytes.delete(args[0]);
            perf.gpu.liveBuffers = Math.max(0, perf.gpu.liveBuffers - 1);
            perf.gpu.liveBufferBytes = Math.max(0, perf.gpu.liveBufferBytes - prev);
          }
          return orig.apply(this, args);
        });
        wrap('compileShader', function (orig, args) {
          perf.gpu.shadersCompiled++;
          perf.cur.compiles++;
          if (perf.playableMarkTime !== null) perf.gpu.lateShadersCompiled++;
          return orig.apply(this, args);
        });
        wrap('linkProgram', function (orig, args) {
          perf.gpu.pipelinesCompiled++;
          perf.cur.compiles++;
          if (perf.playableMarkTime !== null) perf.gpu.latePipelinesCompiled++;
          return orig.apply(this, args);
        });
      };

      if (typeof WebGL2RenderingContext !== 'undefined') hookWebGLProto(WebGL2RenderingContext.prototype);
      if (typeof WebGLRenderingContext !== 'undefined') hookWebGLProto(WebGLRenderingContext.prototype);
    }

    // ---------------------------------------------------------------------
    // Hook requestAnimationFrame to measure real per-tick delta & JS time
    // ---------------------------------------------------------------------
    const origRAF = window.requestAnimationFrame.bind(window);
    let activeTickTs = null;
    let tickJsMs = 0;
    let tickCallbacks = 0;
    let skipNextFlush = false;

    function flushTick(nextTs) {
      if (activeTickTs === null) return;
      const delta = nextTs - activeTickTs;
      perf.totalRafTicks++;
      if (perf.sampling && delta > 0) {
        if (skipNextFlush) {
          skipNextFlush = false;
        } else {
          const c = perf.cur;
          perf.samples.push({
            deltaMs: delta,
            jsMs: tickJsMs,
            callbacks: tickCallbacks,
            presented: c.drawCalls > 0 || c.submits > 0,
            drawCalls: c.drawCalls,
            depthDrawCalls: c.depthDrawCalls,
            colorDrawCalls: c.colorDrawCalls,
            instancedDraws: c.instancedDraws,
            instances: c.instances,
            triangles: c.triangles,
            depthTriangles: c.depthTriangles,
            colorTriangles: c.colorTriangles,
            lines: c.lines,
            points: c.points,
            renderPasses: c.renderPasses,
            depthPasses: c.depthPasses,
            colorPasses: c.colorPasses,
            pipelineSwitches: c.pipelineSwitches,
            framebufferSwitches: c.framebufferSwitches,
            bufferWrites: c.bufferWrites,
            bufferWriteBytes: c.bufferWriteBytes,
            textureWrites: c.textureWrites,
            textureWriteBytes: c.textureWriteBytes,
            externalImageCopies: c.externalImageCopies,
            submits: c.submits,
            compiles: c.compiles,
          });
        }
      }
      resetCur();
      tickJsMs = 0;
      tickCallbacks = 0;
    }

    window.requestAnimationFrame = function (cb) {
      return origRAF(function (ts) {
        if (activeTickTs !== ts) {
          if (activeTickTs !== null) flushTick(ts);
          activeTickTs = ts;
        }
        const t0 = performance.now();
        try {
          cb(ts);
        } finally {
          tickJsMs += performance.now() - t0;
          tickCallbacks++;
        }
      });
    };

    perf.startSampling = () => {
      perf.samples.length = 0;
      perf.longTasksWindow.length = 0;
      skipNextFlush = true;
      perf.sampling = true;
    };

    perf.stopSampling = () => {
      perf.sampling = false;
      return {
        samples: perf.samples.slice(),
        longTasks: perf.longTasksWindow.slice(),
      };
    };

    perf.markPlayable = () => {
      if (perf.playableMarkTime === null) perf.playableMarkTime = performance.now();
    };
  })();`
}

// ---------------------------------------------------------------------------
// DOM / CSS compositor audit (runs AFTER frame-time sampling to stay pure)
// ---------------------------------------------------------------------------
async function auditDomAndCss(page, mutationWindowMs = 1200) {
  return page.evaluate(async (windowMs) => {
    const canvas = document.getElementById('game') || document.getElementById('flakes')
    const canvasRect = canvas ? canvas.getBoundingClientRect() : null
    const overlaps = (r) => {
      if (!canvasRect || !r.width || !r.height) return false
      return !(r.right <= canvasRect.left || r.left >= canvasRect.right || r.bottom <= canvasRect.top || r.top >= canvasRect.bottom)
    }
    const describeEl = (el) => {
      if (!el || el.nodeType !== 1) return String(el?.nodeName || 'text')
      let s = el.tagName.toLowerCase()
      if (el.id) s += '#' + el.id
      if (el.classList?.length) s += '.' + [...el.classList].slice(0, 3).join('.')
      return s
    }

    const all = document.getElementsByTagName('*')
    const backdropFilters = []
    const cssFilters = []
    for (let i = 0; i < all.length; i++) {
      const el = all[i]
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue
      const r = el.getBoundingClientRect()
      if (r.width <= 0 || r.height <= 0) continue
      const bf = cs.backdropFilter && cs.backdropFilter !== 'none' ? cs.backdropFilter : cs.webkitBackdropFilter && cs.webkitBackdropFilter !== 'none' ? cs.webkitBackdropFilter : null
      if (bf) {
        backdropFilters.push({
          selector: describeEl(el),
          value: bf,
          areaPx: Math.round(r.width * r.height),
          overlapsCanvas: overlaps(r),
        })
      }
      if (cs.filter && cs.filter !== 'none') {
        cssFilters.push({
          selector: describeEl(el),
          value: cs.filter,
          areaPx: Math.round(r.width * r.height),
          overlapsCanvas: overlaps(r),
        })
      }
    }

    // Measure live DOM mutations over mutationWindowMs
    const counts = new Map()
    let totalMutations = 0
    const startTicks = window.__viaPerf?.totalRafTicks || 0
    const mo = new MutationObserver((records) => {
      for (const rec of records) {
        totalMutations++
        const key = `${describeEl(rec.target)} [${rec.type}${rec.attributeName ? ':' + rec.attributeName : ''}]`
        counts.set(key, (counts.get(key) || 0) + 1)
      }
    })
    mo.observe(document.body, { childList: true, attributes: true, characterData: true, subtree: true })
    await new Promise((r) => setTimeout(r, windowMs))
    mo.disconnect()
    const elapsedTicks = Math.max(1, (window.__viaPerf?.totalRafTicks || 0) - startTicks)
    const topMutated = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([target, count]) => ({ target, count }))

    // Check WebGL error once (outside timing window)
    let webglError = 0
    for (const gl of window.__viaPerf?.glContexts || []) {
      try {
        const err = gl.getError()
        if (err && !webglError) webglError = err
      } catch {}
    }

    const gameCanvas = document.getElementById('game')
    const mem = performance.memory
      ? {
          usedJSHeapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(2),
          totalJSHeapMB: +(performance.memory.totalJSHeapSize / 1048576).toFixed(2),
          heapLimitMB: +(performance.memory.jsHeapSizeLimit / 1048576).toFixed(2),
        }
      : null

    return {
      domNodeCount: all.length,
      activeBackdropFilters: backdropFilters,
      backdropFiltersOverCanvas: backdropFilters.filter((x) => x.overlapsCanvas).length,
      activeCssFilters: cssFilters,
      cssFiltersOverCanvas: cssFilters.filter((x) => x.overlapsCanvas).length,
      domMutationsTotal: totalMutations,
      domMutationsPerSec: +((totalMutations * 1000) / windowMs).toFixed(1),
      domMutationsPerFrame: +(totalMutations / elapsedTicks).toFixed(2),
      topMutated,
      webglError,
      memory: mem,
      canvas: gameCanvas
        ? {
            cssWidth: Math.round(gameCanvas.getBoundingClientRect().width),
            cssHeight: Math.round(gameCanvas.getBoundingClientRect().height),
            bufferWidth: gameCanvas.width,
            bufferHeight: gameCanvas.height,
            pixels: gameCanvas.width * gameCanvas.height,
            effectiveDpr: +(gameCanvas.width / Math.max(1, gameCanvas.getBoundingClientRect().width)).toFixed(2),
          }
        : null,
    }
  }, mutationWindowMs)
}

// ---------------------------------------------------------------------------
// Sampling a view cleanly: warmup -> sample frames -> CDP metrics -> DOM audit -> PNG
// ---------------------------------------------------------------------------
async function measureView({ page, cdp, profile, viewId, viewLabel, outDir, warmupFrames, sampleFrames, isTitle = false, skipScreenshot = false }) {
  // Warm up (let camera settle & pipelines finish)
  await page.evaluate(
    (n) =>
      new Promise((resolve) => {
        let left = n
        const step = () => (--left <= 0 ? resolve() : requestAnimationFrame(step))
        requestAnimationFrame(step)
      }),
    warmupFrames,
  )

  const cdpBefore = await cdp.send('Performance.getMetrics')
  const mapMetrics = (m) => Object.fromEntries(m.metrics.map((x) => [x.name, x.value]))
  const mBefore = mapMetrics(cdpBefore)

  // Start clean sampling window (NO screenshots, NO MutationObserver, NO readbacks!)
  await page.evaluate(() => window.__viaPerf.startSampling())

  // Wait for sampleFrames RAF ticks (with a hard wall-clock safety cap of 15s)
  const wallStart = Date.now()
  await page.evaluate(
    ({ target, maxMs }) =>
      new Promise((resolve) => {
        const start = performance.now()
        const check = () => {
          if (window.__viaPerf.samples.length >= target || performance.now() - start >= maxMs) return resolve()
          setTimeout(check, 50)
        }
        setTimeout(check, 50)
      }),
    { target: sampleFrames, maxMs: 18000 },
  )
  const wallMs = Date.now() - wallStart

  const { samples, longTasks } = await page.evaluate(() => window.__viaPerf.stopSampling())
  const cdpAfter = await cdp.send('Performance.getMetrics')
  const mAfter = mapMetrics(cdpAfter)

  const gpuSnap = await page.evaluate(() => ({
    backendHook: window.__viaPerf.backendHook,
    ...window.__viaPerf.gpu,
    largestTextures: [...window.__viaPerf.gpu.largestTextures].sort((a, b) => b.bytes - a.bytes).slice(0, 15),
  }))

  const gameState = await page.evaluate(() => {
    const s = window.viaLattea?.state()
    if (!s) return null
    return {
      backend: s.backend,
      mode: s.mode,
      p: s.p?.map((v) => +v.toFixed(2)),
      height: s.height != null ? +s.height.toFixed(2) : null,
      camYaw: s.camYaw != null ? +s.camYaw.toFixed(3) : null,
      lookUp: s.lookUp != null ? +s.lookUp.toFixed(3) : null,
      speed: s.speed != null ? +s.speed.toFixed(2) : null,
      hour: s.hour != null ? +s.hour.toFixed(2) : null,
      interior: s.interior || null,
      street: s.street || null,
      route: s.route?.name || null,
      surface: s.surface || null,
      onDeck: !!s.onDeck,
    }
  })

  // Summarize frame timings
  const deltas = samples.map((s) => s.deltaMs)
  const jsTimes = samples.map((s) => s.jsMs)
  const deltaStats = summarizeSeries(deltas)
  const jsStats = summarizeSeries(jsTimes)
  const presentedSamples = samples.filter((s) => s.presented)
  const gpuSamples = isTitle ? samples : presentedSamples.length ? presentedSamples : samples
  const over16 = deltas.filter((d) => d > 16.7).length
  const over33 = deltas.filter((d) => d > 33.3).length
  const over2xMed = deltaStats.p50 > 0 ? deltas.filter((d) => d > deltaStats.p50 * 2).length : 0

  // 1% low FPS (average of slowest 1% frames, at least 1 frame)
  const sortedDesc = [...deltas].sort((a, b) => b - a)
  const worstCount = Math.max(1, Math.ceil(sortedDesc.length * 0.01))
  const worstMean = sortedDesc.slice(0, worstCount).reduce((a, b) => a + b, 0) / worstCount
  const avgFps = deltaStats.mean > 0 ? +(1000 / deltaStats.mean).toFixed(1) : 0
  const p50Fps = deltaStats.p50 > 0 ? +(1000 / deltaStats.p50).toFixed(1) : 0
  const onePercentLowFps = worstMean > 0 ? +(1000 / worstMean).toFixed(1) : 0
  const presentedFps = wallMs > 0 ? +((presentedSamples.length * 1000) / wallMs).toFixed(1) : 0

  const longTaskTbt = longTasks.reduce((a, t) => a + Math.max(0, t.duration - 50), 0)
  const longTaskMax = longTasks.reduce((a, t) => Math.max(a, t.duration), 0)

  const avgField = (arr, fn) => (arr.length ? +(arr.reduce((a, x) => a + fn(x), 0) / arr.length).toFixed(1) : 0)
  const medField = (arr, fn) => (arr.length ? Math.round(quantile(arr.map(fn).sort((a, b) => a - b), 0.5)) : 0)

  const gpuPerFrame = {
    drawCalls: medField(gpuSamples, (s) => s.drawCalls),
    depthDrawCalls: medField(gpuSamples, (s) => s.depthDrawCalls),
    colorDrawCalls: medField(gpuSamples, (s) => s.colorDrawCalls),
    instancedDraws: medField(gpuSamples, (s) => s.instancedDraws),
    instances: medField(gpuSamples, (s) => s.instances),
    triangles: medField(gpuSamples, (s) => s.triangles),
    depthTriangles: medField(gpuSamples, (s) => s.depthTriangles),
    colorTriangles: medField(gpuSamples, (s) => s.colorTriangles),
    lines: medField(gpuSamples, (s) => s.lines),
    points: medField(gpuSamples, (s) => s.points),
    renderPasses: medField(gpuSamples, (s) => s.renderPasses),
    depthPasses: medField(gpuSamples, (s) => s.depthPasses),
    colorPasses: medField(gpuSamples, (s) => s.colorPasses),
    pipelineSwitches: medField(gpuSamples, (s) => s.pipelineSwitches),
    framebufferSwitches: medField(gpuSamples, (s) => s.framebufferSwitches),
    bufferWrites: avgField(gpuSamples, (s) => s.bufferWrites),
    bufferWriteKB: +(avgField(gpuSamples, (s) => s.bufferWriteBytes) / 1024).toFixed(1),
    textureWrites: avgField(gpuSamples, (s) => s.textureWrites),
    textureWriteKB: +(avgField(gpuSamples, (s) => s.textureWriteBytes) / 1024).toFixed(1),
    submits: avgField(gpuSamples, (s) => s.submits),
    compilesInWindow: samples.reduce((a, s) => a + s.compiles, 0),
  }

  // DOM & CSS audit (after timing window so zero contamination)
  const dom = await auditDomAndCss(page, 1000)

  // Capture crisp full-window PNG screenshot (after timing & audit)
  const shotDir = path.join(outDir, profile.id)
  await mkdir(shotDir, { recursive: true })
  const shotPath = path.join(shotDir, `${viewId}.png`)
  let shotStats = null
  if (!skipScreenshot) {
    const pngBuf = await page.screenshot({ path: shotPath, type: 'png' })
    shotStats = analyzePngPixels(pngBuf)
  }

  const cdpDeltas = {
    layoutCount: Math.round((mAfter.LayoutCount || 0) - (mBefore.LayoutCount || 0)),
    recalcStyleCount: Math.round((mAfter.RecalcStyleCount || 0) - (mBefore.RecalcStyleCount || 0)),
    jsHeapUsedMB: mAfter.JSHeapUsedSize ? +(mAfter.JSHeapUsedSize / 1048576).toFixed(2) : dom.memory?.usedJSHeapMB ?? 0,
    nodes: Math.round(mAfter.Nodes || dom.domNodeCount),
  }

  return {
    id: viewId,
    label: viewLabel,
    state: gameState,
    canvas: dom.canvas,
    timing: {
      rafFrames: samples.length,
      presentedFrames: presentedSamples.length,
      wallMs,
      avgFps,
      p50Fps,
      onePercentLowFps,
      presentedFps,
      rafDeltaMs: {
        ...deltaStats,
        over16_7msPct: deltas.length ? +((100 * over16) / deltas.length).toFixed(1) : 0,
        over33_3msPct: deltas.length ? +((100 * over33) / deltas.length).toFixed(1) : 0,
        over2xMedianCount: over2xMed,
      },
      jsCallbackMs: jsStats,
      longTasks: {
        count: longTasks.length,
        totalBlockingMs: +longTaskTbt.toFixed(1),
        maxMs: +longTaskMax.toFixed(1),
      },
    },
    gpu: {
      backendHook: gpuSnap.backendHook,
      perFrame: gpuPerFrame,
      memory: {
        liveTextures: gpuSnap.liveTextures,
        liveTextureMB: +(gpuSnap.liveTextureBytes / 1048576).toFixed(2),
        peakTextureMB: +(gpuSnap.peakTextureBytes / 1048576).toFixed(2),
        liveBuffers: gpuSnap.liveBuffers,
        liveBufferMB: +(gpuSnap.liveBufferBytes / 1048576).toFixed(2),
        peakBufferMB: +(gpuSnap.peakBufferBytes / 1048576).toFixed(2),
        totalVramMB: +((gpuSnap.liveTextureBytes + gpuSnap.liveBufferBytes) / 1048576).toFixed(2),
        shadersCompiled: gpuSnap.shadersCompiled,
        pipelinesCompiled: gpuSnap.pipelinesCompiled,
        lateShadersCompiled: gpuSnap.lateShadersCompiled,
        latePipelinesCompiled: gpuSnap.latePipelinesCompiled,
      },
    },
    memory: {
      jsHeapUsedMB: cdpDeltas.jsHeapUsedMB,
      jsHeapTotalMB: dom.memory?.totalJSHeapMB ?? null,
    },
    dom: {
      nodes: dom.domNodeCount,
      layoutCountDuringSample: cdpDeltas.layoutCount,
      recalcStyleCountDuringSample: cdpDeltas.recalcStyleCount,
      backdropFiltersOverCanvas: dom.backdropFiltersOverCanvas,
      activeBackdropFilters: dom.activeBackdropFilters,
      cssFiltersOverCanvas: dom.cssFiltersOverCanvas,
      activeCssFilters: dom.activeCssFilters,
      domMutationsPerSec: dom.domMutationsPerSec,
      domMutationsPerFrame: dom.domMutationsPerFrame,
      topMutated: dom.topMutated,
    },
    webglError: dom.webglError,
    screenshot: {
      file: path.relative(outDir, shotPath),
      absPath: shotPath,
      ...shotStats,
    },
  }
}

// ---------------------------------------------------------------------------
// Asset category classification for cold-load breakdown
// ---------------------------------------------------------------------------
function classifyAsset(urlStr, mime) {
  let p = urlStr
  try {
    p = new URL(urlStr).pathname.toLowerCase()
  } catch {}
  if (p.endsWith('.glb') || p.endsWith('.gltf')) return 'glb'
  if (p.endsWith('.vl')) return 'terrain(.vl)'
  if (p.endsWith('.png') || p.endsWith('.webp') || p.endsWith('.jpg') || p.endsWith('.jpeg') || p.endsWith('.ktx2')) return 'image/tex'
  if (p.endsWith('.mp3') || p.endsWith('.ogg') || p.endsWith('.wav') || p.endsWith('.m4a')) return 'audio'
  if (p.endsWith('.js') || p.endsWith('.mjs')) return 'js'
  if (p.endsWith('.css')) return 'css'
  if (p.endsWith('.woff2') || p.endsWith('.woff') || p.endsWith('.ttf')) return 'font'
  if (p.endsWith('.json')) return 'json'
  if (p.endsWith('.svg')) return 'svg'
  if (p === '/' || p.endsWith('.html')) return 'html'
  return mime || 'other'
}

// ---------------------------------------------------------------------------
// Run one full device profile
// ---------------------------------------------------------------------------
async function runProfile({ browser, baseUrl, profile, opts }) {
  const context = await browser.newContext({
    viewport: profile.viewport,
    deviceScaleFactor: profile.deviceScaleFactor,
    isMobile: profile.isMobile,
    hasTouch: profile.hasTouch,
    userAgent: profile.userAgent,
  })
  const page = await context.newPage()
  page.setDefaultTimeout(60000)

  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  await cdp.send('Performance.enable')
  if (profile.cpuThrottle > 1) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpuThrottle })
  }

  // Track every network request via CDP for exact wire transfer size
  let networkPhase = 'title'
  const netById = new Map()
  const netFinished = []
  const failedRequests = []
  cdp.on('Network.requestWillBeSent', (e) => {
    if (!/^https?:\/\//i.test(e.request.url)) return
    netById.set(e.requestId, {
      url: e.request.url,
      phase: networkPhase,
      startTs: e.timestamp,
      mimeType: '',
      status: 0,
      transferBytes: 0,
      resourceBytes: 0,
      durationMs: 0,
    })
  })
  cdp.on('Network.responseReceived', (e) => {
    const rec = netById.get(e.requestId)
    if (rec) {
      rec.mimeType = e.response.mimeType || ''
      rec.status = e.response.status
      if (e.response.status >= 400) failedRequests.push(`${e.response.status} ${e.response.url}`)
    }
  })
  cdp.on('Network.loadingFinished', (e) => {
    const rec = netById.get(e.requestId)
    if (rec) {
      rec.transferBytes = Math.max(0, Math.round(e.encodedDataLength || 0))
      rec.durationMs = +((e.timestamp - rec.startTs) * 1000).toFixed(1)
      netFinished.push(rec)
    }
  })
  cdp.on('Network.loadingFailed', (e) => {
    const rec = netById.get(e.requestId)
    if (rec && !e.canceled) failedRequests.push(`FAILED(${e.errorText}) ${rec.url}`)
  })

  const consoleErrors = []
  const consoleWarnings = []
  const pageErrors = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text().slice(0, 240))
    else if (msg.type() === 'warning') consoleWarnings.push(msg.text().slice(0, 240))
  })

  await page.addInitScript(makeInitScript({ bare: opts.bare, quality: opts.quality }))

  const loadStart = Date.now()
  const targetUrl = baseUrl + profile.query
  await page.goto(targetUrl, { waitUntil: 'load', timeout: 60000 })
  await page.evaluate(async () => {
    await document.fonts.ready
    const img = document.querySelector('#photos img')
    if (img && (!img.complete || !img.naturalWidth)) await img.decode().catch(() => {})
  })
  const titleReadyWallMs = Date.now() - loadStart

  // Gather Phase A (title) cold-load metrics
  const titlePerf = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0]
    const paints = Object.fromEntries(performance.getEntriesByType('paint').map((p) => [p.name, +p.startTime.toFixed(1)]))
    const resources = performance.getEntriesByType('resource').map((r) => ({
      name: r.name,
      decodedBodySize: r.decodedBodySize || 0,
      encodedBodySize: r.encodedBodySize || 0,
      transferSize: r.transferSize || 0,
    }))
    const lt = window.__viaPerf.longTasksAll
    const tbt = lt.reduce((a, t) => a + Math.max(0, t.duration - 50), 0)
    return {
      domContentLoadedMs: nav ? +nav.domContentLoadedEventEnd.toFixed(1) : null,
      loadEventMs: nav ? +nav.loadEventEnd.toFixed(1) : null,
      firstPaintMs: paints['first-paint'] ?? null,
      firstContentfulPaintMs: paints['first-contentful-paint'] ?? null,
      longTaskCount: lt.length,
      totalBlockingTimeMs: +tbt.toFixed(1),
      maxLongTaskMs: lt.reduce((a, t) => Math.max(a, t.duration), 0),
      defaultQualityOnDevice: window.__viaPerf.defaultQualityOnDevice,
      coarsePointer: window.__viaPerf.coarsePointer,
      resources,
    }
  })

  const mobile = profile.isMobile
  const tapOrClick = async (locator) => {
    const el = locator.first()
    await el.waitFor({ state: 'visible', timeout: 30000 })
    if (mobile) await el.tap()
    else await el.click()
  }
  const act = (name) => tapOrClick(page.locator(`[data-act="${name}"]:visible`))
  const shouldRunView = (id) => !opts.views || opts.views.includes(id)
  const views = {}

  // ---- VIEW 01: Title / Start screen ----
  if (shouldRunView('01-title')) {
    views['01-title'] = await measureView({
      page,
      cdp,
      profile,
      viewId: '01-title',
      viewLabel: 'Title / Start screen (#home)',
      outDir: opts.out,
      warmupFrames: Math.min(16, opts.warmup),
      sampleFrames: Math.min(60, opts.frames),
      isTitle: true,
    })
  }

  // ---- PHASE B COLD BOOT: Click Start riding -> First 3D Frame & Playable ----
  networkPhase = 'boot3d'
  const ltBeforeBoot = await page.evaluate(() => window.__viaPerf.longTasksAll.length)
  const clickStartPerf = await page.evaluate(() => performance.now())
  await act('start')
  await page.waitForFunction(
    () =>
      window.viaLattea &&
      document.getElementById('loading')?.hidden === true &&
      document.getElementById('play')?.hidden === false,
    null,
    { timeout: 120000 },
  )
  const bootMetrics = await page.evaluate(
    ({ clickStart, ltOffset }) => {
      window.__viaPerf.markPlayable()
      const playableNow = performance.now()
      const firstFrame = window.__viaPerf.firstCanvasFrameTime
      const bootLT = window.__viaPerf.longTasksAll.slice(ltOffset)
      const tbt = bootLT.reduce((a, t) => a + Math.max(0, t.duration - 50), 0)
      const resources = performance.getEntriesByType('resource').map((r) => ({
        name: r.name,
        decodedBodySize: r.decodedBodySize || 0,
        encodedBodySize: r.encodedBodySize || 0,
        transferSize: r.transferSize || 0,
      }))
      const s = window.viaLattea.state()
      return {
        backend: s.backend,
        clickToFirstCanvasFrameMs: firstFrame !== null ? +(firstFrame - clickStart).toFixed(1) : null,
        clickToPlayableMs: +(playableNow - clickStart).toFixed(1),
        bootLongTaskCount: bootLT.length,
        bootTotalBlockingTimeMs: +tbt.toFixed(1),
        bootMaxLongTaskMs: +bootLT.reduce((a, t) => Math.max(a, t.duration), 0).toFixed(1),
        bootShadersCompiled: window.__viaPerf.gpu.shadersCompiled,
        bootPipelinesCompiled: window.__viaPerf.gpu.pipelinesCompiled,
        bootLiveTextureMB: +(window.__viaPerf.gpu.liveTextureBytes / 1048576).toFixed(2),
        bootLiveBufferMB: +(window.__viaPerf.gpu.liveBufferBytes / 1048576).toFixed(2),
        bootLiveTextures: window.__viaPerf.gpu.liveTextures,
        bootLiveBuffers: window.__viaPerf.gpu.liveBuffers,
        largestTextures: [...window.__viaPerf.gpu.largestTextures].sort((a, b) => b.bytes - a.bytes).slice(0, 15),
        resources,
      }
    },
    { clickStart: clickStartPerf, ltOffset: ltBeforeBoot },
  )
  networkPhase = 'runtime'

  // Give late async network finishing events a moment to flush
  await page.waitForTimeout(250)

  // Match decoded sizes from PerformanceResourceTiming into CDP records
  const decodedByUrl = new Map()
  for (const r of bootMetrics.resources) {
    decodedByUrl.set(r.name, Math.max(decodedByUrl.get(r.name) || 0, r.decodedBodySize || 0))
  }
  const coldNet = netFinished.filter((r) => r.phase === 'title' || r.phase === 'boot3d').map((r) => ({
    ...r,
    resourceBytes: decodedByUrl.get(r.url) || r.transferBytes,
    category: classifyAsset(r.url, r.mimeType),
    path: (() => {
      try {
        return new URL(r.url).pathname
      } catch {
        return r.url
      }
    })(),
  }))
  const titleNet = coldNet.filter((r) => r.phase === 'title')
  const byCategory = {}
  for (const r of coldNet) {
    const slot = (byCategory[r.category] ??= { count: 0, transferBytes: 0, resourceBytes: 0 })
    slot.count++
    slot.transferBytes += r.transferBytes
    slot.resourceBytes += r.resourceBytes
  }
  const top15Requests = [...coldNet]
    .sort((a, b) => b.transferBytes - a.transferBytes)
    .slice(0, 15)
    .map((r) => ({
      path: r.path,
      phase: r.phase,
      category: r.category,
      transferKB: +(r.transferBytes / 1024).toFixed(1),
      resourceKB: +(r.resourceBytes / 1024).toFixed(1),
      durationMs: r.durationMs,
    }))

  const coldLoad = {
    backend: bootMetrics.backend,
    pinnedQuality: opts.quality,
    defaultQualityOnDevice: titlePerf.defaultQualityOnDevice,
    coarsePointer: titlePerf.coarsePointer,
    title: {
      domContentLoadedMs: titlePerf.domContentLoadedMs,
      loadEventMs: titlePerf.loadEventMs,
      firstPaintMs: titlePerf.firstPaintMs,
      firstContentfulPaintMs: titlePerf.firstContentfulPaintMs,
      titleReadyWallMs,
      requests: titleNet.length,
      transferBytes: titleNet.reduce((a, r) => a + r.transferBytes, 0),
      resourceBytes: titleNet.reduce((a, r) => a + r.resourceBytes, 0),
      longTaskCount: titlePerf.longTaskCount,
      totalBlockingTimeMs: titlePerf.totalBlockingTimeMs,
      maxLongTaskMs: titlePerf.maxLongTaskMs,
    },
    boot3d: {
      clickToFirstCanvasFrameMs: bootMetrics.clickToFirstCanvasFrameMs,
      clickToPlayableMs: bootMetrics.clickToPlayableMs,
      bootLongTaskCount: bootMetrics.bootLongTaskCount,
      bootTotalBlockingTimeMs: bootMetrics.bootTotalBlockingTimeMs,
      bootMaxLongTaskMs: bootMetrics.bootMaxLongTaskMs,
      bootShadersCompiled: bootMetrics.bootShadersCompiled,
      bootPipelinesCompiled: bootMetrics.bootPipelinesCompiled,
      bootLiveTextures: bootMetrics.bootLiveTextures,
      bootLiveTextureMB: bootMetrics.bootLiveTextureMB,
      bootLiveBuffers: bootMetrics.bootLiveBuffers,
      bootLiveBufferMB: bootMetrics.bootLiveBufferMB,
      largestTextures: bootMetrics.largestTextures.map((t) => ({
        ...t,
        mb: +(t.bytes / 1048576).toFixed(2),
      })),
    },
    totalCold: {
      requests: coldNet.length,
      transferBytes: coldNet.reduce((a, r) => a + r.transferBytes, 0),
      transferMB: +(coldNet.reduce((a, r) => a + r.transferBytes, 0) / 1048576).toFixed(2),
      resourceBytes: coldNet.reduce((a, r) => a + r.resourceBytes, 0),
      resourceMB: +(coldNet.reduce((a, r) => a + r.resourceBytes, 0) / 1048576).toFixed(2),
      byCategory: Object.fromEntries(
        Object.entries(byCategory)
          .sort((a, b) => b[1].transferBytes - a[1].transferBytes)
          .map(([k, v]) => [
            k,
            {
              count: v.count,
              transferMB: +(v.transferBytes / 1048576).toFixed(2),
              resourceMB: +(v.resourceBytes / 1048576).toFixed(2),
            },
          ]),
      ),
      top15Requests,
    },
  }

  // Helpers to navigate via Via Lattea's real UI controls
  async function openMap() {
    if (mobile) await tapOrClick(page.locator('#radar'))
    else await page.keyboard.press('m')
    await page.locator('dialog.map[open], dialog[open] .atlas').first().waitFor({ state: 'visible', timeout: 20000 })
  }

  async function travelViaMap(tab, searchText) {
    await openMap()
    await tapOrClick(page.locator(`[data-tab="${tab}"]`))
    const search = page.locator('input[aria-label="Search map"]:visible').first()
    await search.fill(searchText)
    await tapOrClick(page.locator('.list [data-index]'))
    await page.waitForTimeout(250)
    await tapOrClick(page.locator('#jump [data-act^="travel:"], .jump-card [data-act^="travel:"]'))
    // Wait until either the map closes, a cafe menu opens, or a ticket purchase prompt opens
    await page.waitForFunction(
      () =>
        document.querySelector('dialog[open]') === null ||
        document.querySelector('dialog.cafe[open]') !== null ||
        document.querySelector('dialog[open] [data-act="purchase"]') !== null,
      null,
      { timeout: 30000 },
    )
    const purchase = page.locator('dialog[open] [data-act="purchase"]')
    if (await purchase.isVisible().catch(() => false)) {
      await tapOrClick(purchase)
      await page.waitForFunction(() => document.querySelector('dialog[open]') === null, null, { timeout: 30000 })
    }
  }

  const until = (field, value, timeout = 30000) =>
    page.waitForFunction(([k, v]) => window.viaLattea?.state()?.[k] === v, [field, value], { timeout })

  // ---- VIEW 02: Sestriere Base & Crowd ----
  if (shouldRunView('02-sestriere-base')) {
    views['02-sestriere-base'] = await measureView({
      page,
      cdp,
      profile,
      viewId: '02-sestriere-base',
      viewLabel: 'Sestriere base square, lifts & crowd',
      outDir: opts.out,
      warmupFrames: opts.warmup,
      sampleFrames: opts.frames,
    })
  }

  // ---- VIEW 03: Sestriere Village / Shopfronts (Surf Shoppe frontage) ----
  const needShop = shouldRunView('03-shopfronts') || shouldRunView('04-shop-interior')
  if (needShop) {
    await travelViaMap('doors', 'Surf Shoppe')
    await until('mode', 'walk')
    if (shouldRunView('03-shopfronts')) {
      views['03-shopfronts'] = await measureView({
        page,
        cdp,
        profile,
        viewId: '03-shopfronts',
        viewLabel: 'Sestriere shopfronts & glass (Surf Shoppe)',
        outDir: opts.out,
        warmupFrames: opts.warmup,
        sampleFrames: opts.frames,
      })
    }
  }

  // ---- VIEW 04: Shop Interior with Live Off-Axis Alpine Windows ----
  if (shouldRunView('04-shop-interior')) {
    await until('interact', 'enter')
    if (mobile) await act('interact')
    else await page.keyboard.press('e')
    await until('mode', 'inside')
    views['04-shop-interior'] = await measureView({
      page,
      cdp,
      profile,
      viewId: '04-shop-interior',
      viewLabel: 'Shop interior + live alpine windows (Surf Shoppe)',
      outDir: opts.out,
      warmupFrames: opts.warmup,
      sampleFrames: opts.frames,
    })
    // Exit back outside cleanly
    if (mobile) await tapOrClick(page.locator('#touch [data-key="f"]'))
    else await page.keyboard.press('f')
    await until('mode', 'walk')
  }

  // ---- VIEW 05: Chalet Terrace & Wide Alpine Panorama (La Tana della Volpe) ----
  if (shouldRunView('05-chalet-panorama')) {
    await travelViaMap('huts', 'La Tana della Volpe')
    const closeBtn = page.locator('dialog[open] [data-act="close"]')
    if (await closeBtn.isVisible().catch(() => false)) {
      await tapOrClick(closeBtn)
    }
    await until('mode', 'walk')
    views['05-chalet-panorama'] = await measureView({
      page,
      cdp,
      profile,
      viewId: '05-chalet-panorama',
      viewLabel: 'Chalet terrace & alpine panorama (La Tana della Volpe)',
      outDir: opts.out,
      warmupFrames: opts.warmup,
      sampleFrames: opts.frames,
    })
  }

  // ---- VIEW 06: Alpine Piste Riding with Snow Shader & Conifers ----
  if (shouldRunView('06-alpine-piste')) {
    await travelViaMap('runs', 'Kandahar Agnelli')
    await until('mode', 'ride')
    // Measure live downhill riding (snow shader, physics, tracks, snow spray, conifers)
    const pisteResult = await measureView({
      page,
      cdp,
      profile,
      viewId: '06-alpine-piste',
      viewLabel: 'Alpine piste snow shader & conifers (Kandahar Agnelli)',
      outDir: opts.out,
      warmupFrames: opts.warmup,
      sampleFrames: opts.frames,
      skipScreenshot: true,
    })
    // Re-enter run start and engage brake on tick 0 (synchronously right after the
    // travel click invokes startRun) so fixed-timestep physics brakes from speed=3.25
    // to 0 at the exact same world coordinates independent of FPS / CPU throttling.
    await openMap()
    await tapOrClick(page.locator('[data-tab="runs"]'))
    await page.locator('input[aria-label="Search map"]:visible').first().fill('Kandahar Agnelli')
    await tapOrClick(page.locator('.list [data-index]'))
    await page.waitForTimeout(250)
    await page.evaluate(() => {
      const handler = () => {
        // Defer one microtask so main.js's click -> act('travel:...') -> startRun() completes first
        queueMicrotask(() => {
          document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 's', bubbles: true }))
        })
      }
      window.addEventListener('click', handler, { once: true })
    })
    await tapOrClick(page.locator('#jump [data-act^="travel:"], .jump-card [data-act^="travel:"]'))
    await until('mode', 'ride')
    await until('speed', 0, 30000)
    await page.waitForTimeout(250)
    const pngBuf = await page.screenshot({ path: pisteResult.screenshot.absPath, type: 'png' })
    Object.assign(pisteResult.screenshot, analyzePngPixels(pngBuf))
    await page.evaluate(() => {
      document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 's', bubbles: true }))
    })
    views['06-alpine-piste'] = pisteResult
  }

  // ---- VIEW 07: Piazzale Kandahar Car, Dense Traffic & Village Skyline ----
  if (shouldRunView('07-kandahar-traffic')) {
    await act('pause')
    await tapOrClick(page.locator('dialog[open] [data-act="trip:home"]'))
    await tapOrClick(page.locator('dialog[open] [data-act="trip:towns"]'))
    await page.locator('dialog[open] [name="village"]').selectOption('0')
    await tapOrClick(page.locator('dialog[open] [data-act="travel:kandahar"]'))
    await until('mode', 'drive', 60000)
    views['07-kandahar-traffic'] = await measureView({
      page,
      cdp,
      profile,
      viewId: '07-kandahar-traffic',
      viewLabel: 'Piazzale Kandahar car, parking & village traffic',
      outDir: opts.out,
      warmupFrames: opts.warmup,
      sampleFrames: opts.frames,
    })
  }

  await cdp.detach().catch(() => {})
  await context.close()

  // Aggregate 3D views summary (exclude 01-title)
  const views3d = Object.values(views).filter((v) => v.id !== '01-title')
  const maxField = (fn) => (views3d.length ? Math.max(...views3d.map(fn)) : 0)
  const avgField = (fn) => (views3d.length ? +(views3d.reduce((a, v) => a + fn(v), 0) / views3d.length).toFixed(2) : 0)

  return {
    profile: {
      id: profile.id,
      label: profile.label,
      viewport: profile.viewport,
      deviceScaleFactor: profile.deviceScaleFactor,
      isMobile: profile.isMobile,
      cpuThrottle: profile.cpuThrottle,
      backend: coldLoad.backend,
      pinnedQuality: opts.quality,
      defaultQualityOnDevice: coldLoad.defaultQualityOnDevice,
    },
    coldLoad,
    views,
    summary3d: {
      avgP50FrameMs: avgField((v) => v.timing.rafDeltaMs.p50),
      worstP95FrameMs: maxField((v) => v.timing.rafDeltaMs.p95),
      worstP99FrameMs: maxField((v) => v.timing.rafDeltaMs.p99),
      avgJsCallbackP50Ms: avgField((v) => v.timing.jsCallbackMs.p50),
      worstJsCallbackP95Ms: maxField((v) => v.timing.jsCallbackMs.p95),
      minOnePercentLowFps: views3d.length ? Math.min(...views3d.map((v) => v.timing.onePercentLowFps)) : 0,
      maxDrawCalls: maxField((v) => v.gpu.perFrame.drawCalls),
      avgDrawCalls: Math.round(avgField((v) => v.gpu.perFrame.drawCalls)),
      maxTriangles: maxField((v) => v.gpu.perFrame.triangles),
      maxRenderPasses: maxField((v) => v.gpu.perFrame.renderPasses),
      peakTextureMB: maxField((v) => v.gpu.memory.peakTextureMB),
      peakBufferMB: maxField((v) => v.gpu.memory.peakBufferMB),
      maxTotalVramMB: maxField((v) => v.gpu.memory.totalVramMB),
      maxJsHeapMB: maxField((v) => v.memory.jsHeapUsedMB),
      totalLateCompiles: views3d.reduce((a, v) => a + v.gpu.perFrame.compilesInWindow, 0),
      maxBackdropFiltersOverCanvas: maxField((v) => v.dom.backdropFiltersOverCanvas),
    },
    errors: {
      consoleErrors,
      consoleWarningsCount: consoleWarnings.length,
      pageErrors,
      failedRequests,
    },
  }
}

// ---------------------------------------------------------------------------
// Formatting helpers for readable console summary & comparison tables
// ---------------------------------------------------------------------------
function pad(s, n, right = false) {
  const str = String(s)
  if (str.length >= n) return str
  return right ? ' '.repeat(n - str.length) + str : str + ' '.repeat(n - str.length)
}

function fmtDelta(before, after, unit = '', lowerIsBetter = true) {
  if (before === undefined || after === undefined || before === null || after === null) return 'n/a'
  const diff = after - before
  const pct = before !== 0 ? (diff / before) * 100 : 0
  const sign = diff > 0 ? '+' : ''
  const tag = Math.abs(pct) < 1 ? '=' : (lowerIsBetter ? diff < 0 : diff > 0) ? 'BETTER' : 'WORSE'
  return `${before}${unit} -> ${after}${unit} (${sign}${diff.toFixed(1)}${unit}, ${sign}${pct.toFixed(1)}% ${tag})`
}

function printReport(report) {
  console.log('\n================================================================================')
  console.log(`VIA LATTEA PERFORMANCE BENCHMARK — commit ${report.meta.gitSha} (${report.meta.timestamp})`)
  console.log(`Host: ${report.meta.cpuModel} (${report.meta.cpuCores} cores) | Load1m: ${report.meta.loadAvgStart} -> ${report.meta.loadAvgEnd}`)
  console.log(`GPU: ${report.meta.gpuInfo.glRenderer} | WebGPU: ${report.meta.gpuInfo.webgpuAdapter || 'none'}`)
  console.log(`Quality pinned: ${report.meta.quality} | Frames/view: ${report.meta.frames} | Bare: ${report.meta.bare}`)
  console.log('================================================================================')

  for (const [pid, data] of Object.entries(report.profiles)) {
    const cl = data.coldLoad
    const s = data.summary3d
    console.log(`\n### PROFILE: ${data.profile.label}`)
    console.log(
      `Backend: ${cl.backend} | Pinned: ${cl.pinnedQuality} (Device default: ${cl.defaultQualityOnDevice}) | Errors: page=${data.errors.pageErrors.length} console=${data.errors.consoleErrors.length} net4xx=${data.errors.failedRequests.length}`,
    )
    console.log(
      `Cold Load: Title DCL=${cl.title.domContentLoadedMs}ms FCP=${cl.title.firstContentfulPaintMs}ms Ready=${cl.title.titleReadyWallMs}ms (${cl.title.requests} reqs, ${(cl.title.transferBytes / 1024).toFixed(0)} KB)` +
        ` | Boot3D: 1stFrame=${cl.boot3d.clickToFirstCanvasFrameMs}ms Playable=${cl.boot3d.clickToPlayableMs}ms TBT=${cl.boot3d.bootTotalBlockingTimeMs}ms (maxLT=${cl.boot3d.bootMaxLongTaskMs}ms)` +
        ` | Total: ${cl.totalCold.requests} reqs, ${cl.totalCold.transferMB} MB wire / ${cl.totalCold.resourceMB} MB decoded`,
    )
    console.log(
      `Boot GPU: ${cl.boot3d.bootLiveTextures} textures (${cl.boot3d.bootLiveTextureMB} MB), ${cl.boot3d.bootLiveBuffers} buffers (${cl.boot3d.bootLiveBufferMB} MB), ${cl.boot3d.bootShadersCompiled} shaders, ${cl.boot3d.bootPipelinesCompiled} pipelines`,
    )

    const catStr = Object.entries(cl.totalCold.byCategory)
      .map(([k, v]) => `${k}:${v.transferMB}MB(${v.count})`)
      .join('  ')
    console.log(`Cold Payload by Type: ${catStr}`)

    console.log('\n  ' +
      pad('View', 21) +
      pad('p50ms', 7, true) +
      pad('p95ms', 7, true) +
      pad('p99ms', 7, true) +
      pad('JS50', 7, true) +
      pad('JS95', 7, true) +
      pad('1%FPS', 7, true) +
      pad('Draws', 7, true) +
      pad('DpthD', 7, true) +
      pad('TrisK', 8, true) +
      pad('Pass', 6, true) +
      pad('PipeSw', 7, true) +
      pad('TexMB', 7, true) +
      pad('BufMB', 7, true) +
      pad('HeapMB', 8, true) +
      pad('BF', 4, true) +
      pad('Mut/f', 6, true) +
      pad('BufKB/f', 9, true)
    )
    console.log('  ' + '-'.repeat(134))
    for (const v of Object.values(data.views)) {
      const t = v.timing
      const g = v.gpu.perFrame
      const m = v.gpu.memory
      console.log('  ' +
        pad(v.id, 21) +
        pad(t.rafDeltaMs.p50.toFixed(1), 7, true) +
        pad(t.rafDeltaMs.p95.toFixed(1), 7, true) +
        pad(t.rafDeltaMs.p99.toFixed(1), 7, true) +
        pad(t.jsCallbackMs.p50.toFixed(1), 7, true) +
        pad(t.jsCallbackMs.p95.toFixed(1), 7, true) +
        pad(t.onePercentLowFps.toFixed(1), 7, true) +
        pad(g.drawCalls, 7, true) +
        pad(g.depthDrawCalls, 7, true) +
        pad((g.triangles / 1000).toFixed(0) + 'k', 8, true) +
        pad(g.renderPasses, 6, true) +
        pad(g.pipelineSwitches, 7, true) +
        pad(m.liveTextureMB.toFixed(1), 7, true) +
        pad(m.liveBufferMB.toFixed(1), 7, true) +
        pad(v.memory.jsHeapUsedMB.toFixed(1), 8, true) +
        pad(v.dom.backdropFiltersOverCanvas, 4, true) +
        pad(v.dom.domMutationsPerFrame.toFixed(1), 6, true) +
        pad(g.bufferWriteKB.toFixed(0), 9, true)
      )
    }
    const sampleCanvas = Object.values(data.views).find((v) => v.canvas)?.canvas
    if (sampleCanvas) {
      console.log(
        `  Canvas: CSS ${sampleCanvas.cssWidth}×${sampleCanvas.cssHeight} -> Buffer ${sampleCanvas.bufferWidth}×${sampleCanvas.bufferHeight} (DPR ${sampleCanvas.effectiveDpr}, ${(sampleCanvas.pixels / 1e6).toFixed(2)} MP)`,
      )
    }
    console.log(
      `  3D Summary: avg p50=${s.avgP50FrameMs}ms, worst p99=${s.worstP99FrameMs}ms, avg JS p50=${s.avgJsCallbackP50Ms}ms, maxDraws=${s.maxDrawCalls}, maxTris=${(s.maxTriangles / 1000).toFixed(0)}k, maxPasses=${s.maxRenderPasses}, peakVRAM=${s.maxTotalVramMB}MB, maxHeap=${s.maxJsHeapMB}MB, lateCompiles=${s.totalLateCompiles}`,
    )
    if (pid === Object.keys(report.profiles)[0]) {
      console.log('\n  Top 15 Largest Cold-Load Requests:')
      for (const [idx, r] of cl.totalCold.top15Requests.entries()) {
        console.log(
          `    ${pad(idx + 1 + '.', 4)} ${pad(r.transferKB + ' KB', 11, true)} (raw ${pad(r.resourceKB + ' KB', 10, true)})  ${pad(r.phase, 7)} ${pad(r.category, 13)} ${r.path}`,
        )
      }
    }
  }
}

async function runComparison(baseDir, curReport, outDir) {
  const baseJsonPath = path.join(baseDir, 'baseline.json')
  if (!existsSync(baseJsonPath)) {
    throw new Error(`Baseline file not found: ${baseJsonPath}`)
  }
  const baseReport = JSON.parse(await readFile(baseJsonPath, 'utf8'))
  const comparison = {
    baseCommit: baseReport.meta?.gitSha,
    curCommit: curReport.meta?.gitSha,
    profiles: {},
  }

  console.log('\n================================================================================')
  console.log(`COMPARISON vs BASELINE (${baseDir}, commit ${baseReport.meta?.gitSha} -> ${curReport.meta?.gitSha})`)
  console.log('================================================================================')

  for (const [pid, cur] of Object.entries(curReport.profiles)) {
    const base = baseReport.profiles?.[pid]
    if (!base) continue
    console.log(`\n### DELTA: ${pid}`)
    console.log(`  Cold Transfer MB : ${fmtDelta(base.coldLoad.totalCold.transferMB, cur.coldLoad.totalCold.transferMB, 'MB')}`)
    console.log(`  Cold Requests    : ${fmtDelta(base.coldLoad.totalCold.requests, cur.coldLoad.totalCold.requests, '')}`)
    console.log(`  Boot Playable ms : ${fmtDelta(base.coldLoad.boot3d.clickToPlayableMs, cur.coldLoad.boot3d.clickToPlayableMs, 'ms')}`)
    console.log(`  Boot TBT ms      : ${fmtDelta(base.coldLoad.boot3d.bootTotalBlockingTimeMs, cur.coldLoad.boot3d.bootTotalBlockingTimeMs, 'ms')}`)
    console.log(`  Avg 3D p50 ms    : ${fmtDelta(base.summary3d.avgP50FrameMs, cur.summary3d.avgP50FrameMs, 'ms')}`)
    console.log(`  Avg JS p50 ms    : ${fmtDelta(base.summary3d.avgJsCallbackP50Ms, cur.summary3d.avgJsCallbackP50Ms, 'ms')}`)
    console.log(`  Worst p99 ms     : ${fmtDelta(base.summary3d.worstP99FrameMs, cur.summary3d.worstP99FrameMs, 'ms')}`)
    console.log(`  Max Draw Calls   : ${fmtDelta(base.summary3d.maxDrawCalls, cur.summary3d.maxDrawCalls, '')}`)
    console.log(`  Avg Draw Calls   : ${fmtDelta(base.summary3d.avgDrawCalls, cur.summary3d.avgDrawCalls, '')}`)
    console.log(`  Max Triangles    : ${fmtDelta(base.summary3d.maxTriangles, cur.summary3d.maxTriangles, '')}`)
    console.log(`  Max VRAM MB      : ${fmtDelta(base.summary3d.maxTotalVramMB, cur.summary3d.maxTotalVramMB, 'MB')}`)
    console.log(`  Max JS Heap MB   : ${fmtDelta(base.summary3d.maxJsHeapMB, cur.summary3d.maxJsHeapMB, 'MB')}`)

    const viewDiffs = {}
    console.log('\n  Visual Parity Pixel Diffs & Per-View Deltas:')
    console.log('  ' + pad('View', 21) + pad('MAE', 7, true) + pad('RMSE', 7, true) + pad('PSNR', 8, true) + pad('>2%', 8, true) + pad('>10%', 8, true) + pad('Draws', 15, true) + pad('JS50ms', 16, true) + pad('VRAM', 15, true))
    for (const [vid, cv] of Object.entries(cur.views)) {
      const bv = base.views?.[vid]
      if (!bv) continue
      const baseShot = path.join(baseDir, bv.screenshot.file)
      const curShot = cv.screenshot.absPath
      let px = null
      if (existsSync(baseShot) && existsSync(curShot)) {
        const diffOut = path.join(outDir, 'diffs', `${pid}-${vid}-diff.png`)
        px = await diffPngFiles(baseShot, curShot, diffOut)
      }
      viewDiffs[vid] = {
        pixelDiff: px,
        draws: [bv.gpu.perFrame.drawCalls, cv.gpu.perFrame.drawCalls],
        triangles: [bv.gpu.perFrame.triangles, cv.gpu.perFrame.triangles],
        jsP50Ms: [bv.timing.jsCallbackMs.p50, cv.timing.jsCallbackMs.p50],
        rafP50Ms: [bv.timing.rafDeltaMs.p50, cv.timing.rafDeltaMs.p50],
        vramMB: [bv.gpu.memory.totalVramMB, cv.gpu.memory.totalVramMB],
      }
      const psnrStr = !px ? 'n/a' : !px.dimensionsMatch ? 'DIM!' : px.psnr === Infinity ? 'Inf' : px.psnr.toFixed(1) + 'dB'
      console.log(
        '  ' +
          pad(vid, 21) +
          pad(px?.dimensionsMatch ? px.mae.toFixed(2) : 'n/a', 7, true) +
          pad(px?.dimensionsMatch ? px.rmse.toFixed(2) : 'n/a', 7, true) +
          pad(psnrStr, 8, true) +
          pad(px?.dimensionsMatch ? px.diffPctOver2.toFixed(2) + '%' : 'n/a', 8, true) +
          pad(px?.dimensionsMatch ? px.diffPctOver10.toFixed(2) + '%' : 'n/a', 8, true) +
          pad(`${bv.gpu.perFrame.drawCalls}->${cv.gpu.perFrame.drawCalls}`, 15, true) +
          pad(`${bv.timing.jsCallbackMs.p50.toFixed(1)}->${cv.timing.jsCallbackMs.p50.toFixed(1)}`, 16, true) +
          pad(`${bv.gpu.memory.totalVramMB.toFixed(0)}->${cv.gpu.memory.totalVramMB.toFixed(0)}MB`, 15, true),
      )
    }
    comparison.profiles[pid] = { views: viewDiffs }
  }

  await writeFile(path.join(outDir, 'comparison.json'), JSON.stringify(comparison, null, 2))
  return comparison
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------
async function main() {
  const opts = parseArgs(process.argv)

  if (opts.build || !existsSync(path.join(ROOT, 'dist', 'index.html'))) {
    console.log('Building production bundle (vite build + export-town-drives)...')
    execFileSync(path.join(ROOT, 'node_modules', '.bin', 'vite'), ['build'], { cwd: ROOT, stdio: 'inherit' })
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'export-town-drives.mjs')], { cwd: ROOT, stdio: 'inherit' })
  }

  await mkdir(opts.out, { recursive: true })

  let server = null
  let baseUrl = opts.url
  if (!baseUrl) {
    server = await preview({
      root: ROOT,
      preview: { host: '127.0.0.1', port: 0, strictPort: false },
    })
    baseUrl = server.resolvedUrls.local[0]
  }
  console.log(`Serving dist/ at ${baseUrl}`)

  const launchArgs = [
    '--enable-unsafe-webgpu',
    '--enable-features=Vulkan',
    '--use-angle=gl',
    '--enable-precise-memory-info',
  ]
  const browser = await chromium.launch({ args: launchArgs })

  const loadAvgStart = +os.loadavg()[0].toFixed(2)
  let gitSha = 'unknown'
  try {
    gitSha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim()
  } catch {}

  // Probe GPU info once
  const probePage = await browser.newPage()
  await probePage.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  const gpuInfo = await probePage.evaluate(async () => {
    const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null)
    const c = document.createElement('canvas')
    const gl = c.getContext('webgl2')
    const dbg = gl?.getExtension('WEBGL_debug_renderer_info')
    return {
      webgpuAdapter: a ? `${a.info?.vendor || ''} ${a.info?.architecture || ''} ${a.info?.description || ''}`.trim() : null,
      webgpuFallback: a?.info?.isFallbackAdapter ?? null,
      glRenderer: gl ? (dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : null,
      maxTextureSize: gl ? gl.getParameter(gl.MAX_TEXTURE_SIZE) : null,
    }
  })
  await probePage.close()

  const report = {
    meta: {
      gitSha,
      timestamp: new Date().toISOString(),
      nodeVersion: process.version,
      chromiumVersion: browser.version(),
      cpuModel: os.cpus()[0]?.model || 'unknown',
      cpuCores: os.cpus().length,
      loadAvgStart,
      loadAvgEnd: null,
      gpuInfo,
      quality: opts.quality,
      frames: opts.frames,
      warmup: opts.warmup,
      bare: opts.bare,
    },
    profiles: {},
  }

  let blankFailures = []
  try {
    for (const pid of opts.profiles) {
      const profile = PROFILES[pid]
      if (!profile) throw new Error(`Unknown profile: ${pid}. Valid: ${Object.keys(PROFILES).join(', ')}`)
      console.log(`\nRunning profile: ${profile.label}...`)
      const result = await runProfile({ browser, baseUrl, profile, opts })
      report.profiles[pid] = result
      for (const v of Object.values(result.views)) {
        if (v.screenshot?.isBlank) {
          blankFailures.push(`${pid}/${v.id} (meanLuma=${v.screenshot.meanLuma}, std=${v.screenshot.stdLuma})`)
        }
      }
    }
  } finally {
    await browser.close()
    await server?.close()
  }

  report.meta.loadAvgEnd = +os.loadavg()[0].toFixed(2)

  const reportPath = path.join(opts.out, 'baseline.json')
  await writeFile(reportPath, JSON.stringify(report, null, 2))
  printReport(report)
  console.log(`\nSaved structured report & screenshots to: ${opts.out}`)
  console.log(`JSON report: ${reportPath}`)

  if (opts.compare) {
    await runComparison(opts.compare, report, opts.out)
  }

  if (blankFailures.length) {
    console.error('\nERROR: Blank/black screenshots detected:', blankFailures)
    process.exitCode = 1
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
