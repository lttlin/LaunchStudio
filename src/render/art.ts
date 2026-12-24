import type { Project } from '../project.ts'

export type Ctx = CanvasRenderingContext2D
export function surface(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas.getContext('2d')!
}
export function box(c: Ctx, x: number, y: number, w: number, h: number, r: number, color: string) {
  c.fillStyle = color
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fill()
}

export function orbit(c: Ctx, x: number, y: number, d: number, ink: string) {
  c.save()
  c.translate(x, y)
  c.rotate(-Math.PI * 0.24)
  c.scale(d / 100, d / 100)
  c.fillStyle = ink
  for (let i = -1; i <= 1; i++) {
    const rx = i === 0 ? 50 : 39
    c.beginPath()
    c.ellipse(0, i * 23, rx, 21, 0, 0, 2 * Math.PI)
    c.ellipse(0, i * 23, rx - 10, 10, 0, 0, 2 * Math.PI)
    c.fill('evenodd')
  }
  c.restore()
}
export function logoCanvas() {
  const ctx = surface(160, 160)
  orbit(ctx, 80, 80, 147, '#101017')
  return ctx.canvas
}
type RGB = [number, number, number]
function rgb(hex: string): RGB {
  const value = parseInt(hex.slice(1), 16)
  return [value >> 16, (value >> 8) & 255, value & 255]
}
export function onDark(hex: string) {
  const [r, g, b] = rgb(hex)
  return 0.299 * r + 0.587 * g + 0.114 * b < 140
}
function tint(from: string, to: string, amount: number) {
  const a = rgb(from),
    b = rgb(to)
  return (
    '#' +
    a
      .map((v, k) =>
        Math.round(v + (b[k] - v) * amount)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}

// The two edges of a fold are cubic Bézier curves. The control points cross
// between edges, so the highlights twist around a narrowing band of silk.
type Edge = [number, number, number, number, number, number, number, number]
function ribbon(
  c: Ctx,
  w: number,
  h: number,
  a: Edge,
  b: Edge,
  stops: [number, string][],
  alpha = 1,
) {
  c.save()
  const count = 650
  c.lineWidth = Math.max(w, h) / 350
  c.globalAlpha = alpha
  let k = 0
  for (let i = 0; i <= count; i++) {
    const t = i / count
    if (t > stops[k + 1][0]) k++
    const [f, from] = stops[k],
      [l, to] = stops[k + 1]
    c.strokeStyle = tint(from, to, (t - f) / (l - f))
    const coords = a.map((n, j) => (n + (b[j] - n) * t) * (j % 2 ? h : w))
    c.beginPath()
    c.moveTo(coords[0], coords[1])
    c.bezierCurveTo(coords[2], coords[3], coords[4], coords[5], coords[6], coords[7])
    c.stroke()
  }
  c.restore()
}
function satin(c: Ctx, w: number, h: number, color: string) {
  const paper = '#fffaff',
    light = tint(color, paper, 0.64),
    lavender = tint(color, paper, 0.32)
  const dense = tint(color, '#4a19fc', 0.45),
    shadow = tint(color, '#3014cc', 0.63)
  const sky = tint(color, '#7db9ff', 0.43),
    peach = tint(color, '#ffc7db', 0.62)
  const band: [number, string][] = [
    [0, paper],
    [0.014, light],
    [0.08, lavender],
    [0.18, sky],
    [0.45, dense],
    [0.69, shadow],
    [0.86, color],
    [0.96, peach],
    [1, paper],
  ]
  ribbon(
    c,
    w,
    h,
    [-0.15, 0.95, 0.26, 0.65, 0.14, -0.17, 0.87, -0.18],
    [-0.16, 0.04, 0.23, 0.25, 0.29, -0.3, 0.5, -0.34],
    band,
    0.33,
  )
  ribbon(
    c,
    w,
    h,
    [-0.1, 0.78, 0.27, 0.44, 0.11, -0.16, 0.88, -0.2],
    [-0.13, 0.45, 0.19, 0.49, 0.25, -0.47, 0.73, -0.13],
    [
      [0, paper],
      [0.01, light],
      [0.19, lavender],
      [0.37, color],
      [0.72, dense],
      [0.95, sky],
      [1, light],
    ],
    0.62,
  )
  ribbon(
    c,
    w,
    h,
    [-0.18, 0.63, 0.22, 0.77, 0.18, -0.08, 0.5, -0.15],
    [-0.1, 0.04, 0.26, 0.44, 0.23, -0.16, 0.49, -0.2],
    band,
  )
  ribbon(
    c,
    w,
    h,
    [-0.2, 0.51, 0.14, 0.58, 0.16, -0.08, 0.68, -0.18],
    [-0.2, 0.61, 0.19, 0.06, 0.23, -0.08, 0.24, -0.2],
    [
      [0, paper],
      [0.02, light],
      [0.09, peach],
      [0.27, color],
      [0.61, dense],
      [0.9, sky],
      [1, light],
    ],
    0.65,
  )
  ribbon(
    c,
    w,
    h,
    [-0.1, 0.92, 0.41, 0.51, 0.75, 1.26, 1.1, -0.5],
    [-0.15, 1.5, 0.38, 0.88, 0.93, 0.99, 1.1, 0.56],
    band,
    0.25,
  )
  ribbon(
    c,
    w,
    h,
    [-0.1, 1.08, 0.44, 0.54, 0.82, 1.18, 1.08, -0.48],
    [-0.12, 1.35, 0.36, 0.82, 0.98, 1.28, 1.15, -0.6],
    [
      [0, paper],
      [0.02, light],
      [0.2, lavender],
      [0.49, color],
      [0.74, dense],
      [0.9, sky],
      [1, paper],
    ],
    0.8,
  )
  ribbon(
    c,
    w,
    h,
    [-0.16, 1.17, 0.26, 0.66, 0.97, 1.13, 1.04, -0.45],
    [-0.18, 1.34, 0.51, 1.21, 0.67, 0.49, 1.15, 0.44],
    band,
  )
  ribbon(
    c,
    w,
    h,
    [0.04, 1.19, 0.6, 0.75, 0.88, 1.11, 1.09, -0.15],
    [0.27, 1.5, 0.68, 0.69, 0.81, 0.69, 1.18, 0.63],
    [
      [0, light],
      [0.01, paper],
      [0.13, peach],
      [0.24, lavender],
      [0.53, dense],
      [0.73, shadow],
      [0.94, sky],
      [1, lavender],
    ],
  )
  ribbon(
    c,
    w,
    h,
    [0.21, 1.18, 0.82, 0.89, 0.7, 0.41, 1.2, 0.53],
    [0.48, 1.58, 0.85, 1.01, 0.78, 0.74, 1.16, 0.87],
    [
      [0, paper],
      [0.013, light],
      [0.06, lavender],
      [0.34, color],
      [0.64, dense],
      [0.91, sky],
      [1, light],
    ],
    0.72,
  )
}

const cache = new Map<string, HTMLCanvasElement>()
export function artwork(w: number, h: number, color: string, style: Project['background']) {
  const id = [w, h, color, style].join()
  if (cache.has(id)) return cache.get(id)!
  const c = surface(w, h)
  const g = c.createLinearGradient(0, h, w, 0)
  g.addColorStop(0, tint(color, '#ffc8ed', 0.35))
  g.addColorStop(0.48, tint(color, '#ffffff', 0.45))
  g.addColorStop(1, tint(color, '#9ad5ff', 0.35))
  c.fillStyle = style === 'solid' ? color : g
  c.fillRect(0, 0, w, h)
  if (style !== 'solid') {
    if (style === 'silk') satin(c, w, h, color)
    else {
      const glow = c.createRadialGradient(w * 0.6, h * 0.47, 0, w * 0.55, h * 0.55, w * 0.72)
      glow.addColorStop(0, '#ffffffc0')
      glow.addColorStop(0.65, color + 'aa')
      glow.addColorStop(1, tint(color, '#331e92', 0.65))
      c.fillStyle = glow
      c.fillRect(0, 0, w, h)
    }
    const pixels = c.getImageData(0, 0, w, h)
    let seed = 17
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const noise = (seed / 4294967296 - 0.5) * 10
      for (let j = i; j < i + 3; j++) pixels.data[j] += noise
    }
    c.putImageData(pixels, 0, 0)
  }
  if (cache.size >= 5) cache.delete(cache.keys().next().value!)
  cache.set(id, c.canvas)
  return c.canvas
}
