// Open-source PaddleOCR (PP-OCRv4, Chinese + digits) run with ONNX Runtime, no API key and no server.
// Plain JavaScript on RGBA pixels, so the same code runs in the browser (onnxruntime-web) and in tests
// (onnxruntime-node). Pipeline: the detection model marks where text is, each text box is cut out and
// read by the recognition model, then boxes on the same row are joined into lines.

let DET_LIMIT = 2560 // longest side fed to the detection model
let DET_THRESH = 0.3 // pixel probability that counts as text
let BOX_THRESH = 0.5 // mean probability a box needs to be kept
const UNCLIP = 1.6 // how far a detected box is grown, as in PaddleOCR's unclip ratio
const REC_HEIGHT = 48
const TILE = 640 // detection tile side, a multiple of 32
const OVERLAP = 64 // context each tile shares with its neighbours

/** Bilinear resize of an RGBA image, optionally from a sub-rectangle of the source. */
export function resize(src, width, height, crop = { x: 0, y: 0, w: src.width, h: src.height }) {
  const out = new Uint8ClampedArray(width * height * 4)
  const sx = crop.w / width, sy = crop.h / height
  const W = src.width, H = src.height, d = src.data
  for (let y = 0; y < height; y++) {
    const fy = Math.min(H - 1, Math.max(0, crop.y + (y + 0.5) * sy - 0.5))
    const y0 = Math.floor(fy), y1 = Math.min(H - 1, y0 + 1), wy = fy - y0
    for (let x = 0; x < width; x++) {
      const fx = Math.min(W - 1, Math.max(0, crop.x + (x + 0.5) * sx - 0.5))
      const x0 = Math.floor(fx), x1 = Math.min(W - 1, x0 + 1), wx = fx - x0
      const a = (y0 * W + x0) * 4, b = (y0 * W + x1) * 4, c = (y1 * W + x0) * 4, e = (y1 * W + x1) * 4
      const o = (y * width + x) * 4
      for (let k = 0; k < 3; k++) {
        out[o + k] = (d[a + k] * (1 - wx) + d[b + k] * wx) * (1 - wy) + (d[c + k] * (1 - wx) + d[e + k] * wx) * wy
      }
      out[o + 3] = 255
    }
  }
  return { data: out, width, height }
}

/** Rotates an RGBA image about its centre by `deg` degrees (positive turns the content clockwise), white fill. */
export function rotate(src, deg) {
  const a = (deg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a)
  const W = src.width, H = src.height, cx = W / 2, cy = H / 2, d = src.data
  const out = new Uint8ClampedArray(W * H * 4).fill(255)
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const fx = cos * (x - cx) + sin * (y - cy) + cx, fy = -sin * (x - cx) + cos * (y - cy) + cy
      if (fx < 0 || fy < 0 || fx > W - 1 || fy > H - 1) continue
      const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1), wx = fx - x0, wy = fy - y0
      const p = (y0 * W + x0) * 4, q = (y0 * W + x1) * 4, r = (y1 * W + x0) * 4, t = (y1 * W + x1) * 4, o = (y * W + x) * 4
      for (let k = 0; k < 3; k++) out[o + k] = (d[p + k] * (1 - wx) + d[q + k] * wx) * (1 - wy) + (d[r + k] * (1 - wx) + d[t + k] * wx) * wy
    }
  }
  return { data: out, width: W, height: H }
}

/** Stretches brightness so the darkest 1% of the page is black and the lightest 1% white (dim, grey photos). */
export function autoLevels(src) {
  const hist = new Uint32Array(256), d = src.data, n = src.width * src.height
  for (let i = 0; i < d.length; i += 16) hist[(d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8]++
  const total = Math.ceil(n / 4)
  let lo = 0, hi = 255, acc = 0
  while (lo < 255 && (acc += hist[lo]) < total * 0.01) lo++
  acc = 0
  while (hi > 0 && (acc += hist[hi]) < total * 0.01) hi--
  if (hi - lo < 40 || (lo < 8 && hi > 247)) return src
  const lut = new Uint8ClampedArray(256)
  for (let v = 0; v < 256; v++) lut[v] = ((v - lo) * 255) / (hi - lo)
  const out = new Uint8ClampedArray(d.length)
  for (let i = 0; i < d.length; i += 4) { out[i] = lut[d[i]]; out[i + 1] = lut[d[i + 1]]; out[i + 2] = lut[d[i + 2]]; out[i + 3] = 255 }
  return { data: out, width: src.width, height: src.height }
}

// One float buffer reused for every model input. A page means hundreds of inputs, and a fresh array for
// each leaves the garbage collector so far behind that a phone runs out of memory before it catches up.
let pool = new Float32Array(0)

/** RGBA to a planar BGR float tensor, the channel order PaddleOCR models were trained on. */
function toTensor(ort, img, mean, scale) {
  const n = img.width * img.height
  if (pool.length < 3 * n) pool = new Float32Array(3 * n)
  const f = pool.subarray(0, 3 * n)
  for (let i = 0; i < n; i++) {
    const p = i * 4
    f[i] = (img.data[p + 2] / 255 - mean) * scale
    f[n + i] = (img.data[p + 1] / 255 - mean) * scale
    f[2 * n + i] = (img.data[p] / 255 - mean) * scale
  }
  return new ort.Tensor('float32', f, [1, 3, img.height, img.width])
}

/** Connected text regions in the probability map, as axis-aligned boxes in map pixels. */
function findBoxes(prob, w, h) {
  const seen = new Uint8Array(w * h)
  const stack = new Int32Array(w * h)
  const boxes = []
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || prob[start] < DET_THRESH) continue
    let top = 0, x0 = w, y0 = h, x1 = 0, y1 = 0, sum = 0, count = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0
    stack[top++] = start
    seen[start] = 1
    while (top) {
      const i = stack[--top]
      const x = i % w, y = (i - x) / w
      sum += prob[i]; count++
      sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      const next = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]
      for (const j of next) if (j >= 0 && !seen[j] && prob[j] >= DET_THRESH) { seen[j] = 1; stack[top++] = j }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1
    if (Math.min(bw, bh) < 3 || sum / count < BOX_THRESH) continue
    const grow = (bw * bh * UNCLIP) / (2 * (bw + bh))
    // Orientation of the region from its second moments, used to spot a photo taken at a slant.
    const mx = sx / count, my = sy / count
    const angle = 0.5 * Math.atan2(2 * (sxy / count - mx * my), sxx / count - mx * mx - (syy / count - my * my))
    boxes.push({ x0: x0 - grow, y0: y0 - grow, x1: x1 + 1 + grow, y1: y1 + 1 + grow, angle, long: bw > bh * 5 && bw > 40 })
  }
  return boxes
}

function decode(output, keys) {
  const [, steps, classes] = output.dims
  const data = output.data
  let text = '', last = 0, sum = 0, count = 0
  for (let t = 0; t < steps; t++) {
    let best = 0, bestP = -Infinity
    for (let c = 0; c < classes; c++) { const p = data[t * classes + c]; if (p > bestP) { bestP = p; best = c } }
    if (best !== 0 && best !== last) { text += keys[best - 1] ?? ''; sum += bestP; count++ }
    last = best
  }
  return { text, score: count ? sum / count : 0 }
}

/** Joins boxes whose middles sit on the same row into lines, read left to right, top to bottom. */
export function groupLines(words) {
  if (!words.length) return []
  const avg = words.reduce((s, w) => s + (w.box[3] - w.box[1]), 0) / words.length
  const rows = []
  for (const w of [...words].sort((a, b) => a.box[1] - b.box[1])) {
    const mid = (w.box[1] + w.box[3]) / 2
    const row = rows.find(r => Math.abs(r.mid - mid) < avg / 2)
    if (row) row.words.push(w)
    else rows.push({ mid, words: [w] })
  }
  return rows.sort((a, b) => a.mid - b.mid).map(r => {
    const ws = r.words.sort((a, b) => a.box[0] - b.box[0])
    return {
      text: ws.map(w => w.text).join(' '),
      words: ws,
      box: [Math.min(...ws.map(w => w.box[0])), Math.min(...ws.map(w => w.box[1])), Math.max(...ws.map(w => w.box[2])), Math.max(...ws.map(w => w.box[3]))],
    }
  })
}

/**
 * Loads the two models. `ort` is onnxruntime-web or onnxruntime-node; models are bytes; keys is the
 * character list text (one per line). Returns { read(image) } where image is { data: RGBA, width, height }.
 */
export async function createOcr({ ort, det, rec, keys, sessionOptions = {}, thresh, boxThresh, detLimit }) {
  if (thresh) DET_THRESH = thresh
  if (detLimit) DET_LIMIT = detLimit
  if (boxThresh) BOX_THRESH = boxThresh
  const detSession = await ort.InferenceSession.create(det, sessionOptions)
  const recSession = await ort.InferenceSession.create(rec, sessionOptions)
  const dict = [...keys.replace(/\r/g, '').split('\n').filter((k, i, a) => i < a.length - 1 || k), ' ']

  // The detection model runs on tiles and the probability maps are stitched back together, so memory
  // stays the same however large the page is (a whole page at once needs over a gigabyte on a phone).
  async function detect(image) {
    const scale = Math.min(1, DET_LIMIT / Math.max(image.width, image.height))
    const dw = Math.max(32, Math.round((image.width * scale) / 32) * 32)
    const dh = Math.max(32, Math.round((image.height * scale) / 32) * 32)
    const small = dw === image.width && dh === image.height ? image : resize(image, dw, dh)
    const prob = new Float32Array(dw * dh)
    const tw = Math.min(TILE, dw), th = Math.min(TILE, dh)
    const starts = (size, t) => {
      const out = []
      for (let p = 0; ; p += t - 2 * OVERLAP) { out.push(Math.min(p, size - t)); if (p + t >= size) break }
      return out
    }
    for (const y0 of starts(dh, th)) {
      for (const x0 of starts(dw, tw)) {
        const tile = { data: new Uint8ClampedArray(tw * th * 4), width: tw, height: th }
        for (let y = 0; y < th; y++) tile.data.set(small.data.subarray(((y0 + y) * dw + x0) * 4, ((y0 + y) * dw + x0 + tw) * 4), y * tw * 4)
        const out = (await detSession.run({ [detSession.inputNames[0]]: toTensor(ort, tile, 0, 1) }))[detSession.outputNames[0]].data
        // Keep each tile's middle; its edges see too little of the page around them.
        const kx0 = x0 === 0 ? 0 : OVERLAP, ky0 = y0 === 0 ? 0 : OVERLAP
        const kx1 = x0 + tw >= dw ? tw : tw - OVERLAP, ky1 = y0 + th >= dh ? th : th - OVERLAP
        for (let y = ky0; y < ky1; y++) prob.set(out.subarray(y * tw + kx0, y * tw + kx1), (y0 + y) * dw + x0 + kx0)
      }
    }
    return { found: findBoxes(prob, dw, dh), rx: image.width / dw, ry: image.height / dh }
  }

  async function read(input, { onProgress } = {}) {
    let image = autoLevels(input)
    let { found, rx, ry } = await detect(image)
    // Straighten a slanted photo first: rows of text that are not level would otherwise be cut apart.
    const angles = found.filter(b => b.long).map(b => b.angle).sort((a, b) => a - b)
    const skew = angles.length >= 5 ? (angles[angles.length >> 1] * 180) / Math.PI : 0
    if (Math.abs(skew) > 0.4 && Math.abs(skew) < 15) {
      image = rotate(image, -skew)
      ;({ found, rx, ry } = await detect(image))
    }
    const boxes = found.map(b => ({
      x: Math.max(0, b.x0 * rx), y: Math.max(0, b.y0 * ry),
      x2: Math.min(image.width, b.x1 * rx), y2: Math.min(image.height, b.y1 * ry),
    }))
    const words = []
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i]
      const w = b.x2 - b.x, h = b.y2 - b.y
      if (w < 4 || h < 4) continue
      const rw = Math.max(16, Math.min(1600, Math.round((w * REC_HEIGHT) / h)))
      const crop = resize(image, rw, REC_HEIGHT, { x: b.x, y: b.y, w, h })
      const out = (await recSession.run({ [recSession.inputNames[0]]: toTensor(ort, crop, 0.5, 2) }))[recSession.outputNames[0]]
      const { text, score } = decode(out, dict)
      if (text.trim() && score >= 0.5) words.push({ text: text.trim(), score, box: [b.x, b.y, b.x2, b.y2] })
      onProgress?.((i + 1) / boxes.length)
    }
    return { lines: groupLines(words), words, skew, width: image.width, height: image.height }
  }

  return { read }
}
