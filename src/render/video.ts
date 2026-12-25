import { frameAt, captionOf, sizes, usesScreenshot, type Project, type Scene } from '../project.ts'
import type { Locale, Translate } from '../i18n.ts'
import { artwork, box, onDark, orbit, surface, type Ctx } from './art.ts'
import { wrap, ellipsis } from './text.ts'

type Media = HTMLCanvasElement | HTMLImageElement
export type Assets = Map<string, Media>
export const fonts = {
  modern: '"Helvetica Neue", Arial, sans-serif',
  editorial: 'Georgia, serif',
  mono: '"Courier New", monospace',
}
export interface Video {
  p: Project
  assets: Assets
  t: Translate
  locale: Locale
}

function textBlock(
  c: Ctx,
  str: string,
  x: number,
  y: number,
  width: number,
  size: number,
  font: string,
  weight: number,
  color: string,
  maxLines: number,
) {
  if (!str.trim()) return
  const measure = (s: string) => c.measureText(s).width
  const min = size * 0.58
  let lines: string[]
  do {
    c.font = weight + ' ' + size + 'px ' + font
    lines = wrap(str.trim(), width, measure)
    if (lines.length <= maxLines || size <= min) break
    size *= 0.92
  } while (true)
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines)
    lines[maxLines - 1] = ellipsis(lines[maxLines - 1], width, measure)
  }
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = color
  lines.forEach((line, i) =>
    c.fillText(line, x, y + (i - (lines.length - 1) / 2) * size * 1.24, width),
  )
}

function lockup(
  c: Ctx,
  { p, assets }: Video,
  x: number,
  y: number,
  size: number,
  limit: number,
  ink: string,
) {
  c.save()
  c.translate(x, y)
  c.font = '700 ' + size + 'px ' + fonts[p.font]
  c.letterSpacing = -(size * 0.033) + 'px'
  c.textBaseline = 'alphabetic'
  c.textAlign = 'left'
  const metrics = c.measureText(p.name)
  const textWidth = metrics.width
  const logo = assets.get(p.logo)
  const logoWidth = logo ? Math.min(size * 2, (logo.width / logo.height) * size * 0.94) : 0
  const width = textWidth + logoWidth + (logoWidth && textWidth ? size * 0.13 : 0)
  const scale = Math.min(1, limit / Math.max(width, 1))
  c.scale(scale, scale)
  if (p.logo === 'orbit') orbit(c, -width / 2 + logoWidth / 2, 0, size * 0.96, ink)
  else if (logo) {
    const h = (logoWidth * logo.height) / logo.width
    c.drawImage(logo, -width / 2, -h / 2, logoWidth, h)
  }
  c.fillStyle = ink
  c.fillText(
    p.name,
    width / 2 - textWidth,
    (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2,
  )
  c.restore()
}

function screen(c: Ctx, img: Media, x: number, y: number, w: number, h: number, zoom: number) {
  const fit = Math.min(w / img.width, h / img.height) * zoom
  const sw = img.width * fit,
    sh = img.height * fit
  c.save()
  c.translate(x - sw / 2, y - sh / 2)
  const r = Math.min(sw, sh) * 0.034
  c.shadowColor = '#14054040'
  c.shadowBlur = Math.min(sw, sh) * 0.09
  c.shadowOffsetY = sh * 0.036
  box(c, 0, 0, sw, sh, r, '#fff')
  c.shadowColor = 'transparent'
  c.beginPath()
  c.roundRect(0, 0, sw, sh, r)
  c.clip()
  c.drawImage(img, 0, 0, sw, sh)
  c.restore()
}

function compose(c: Ctx, v: Video, scene: Scene, progress: number) {
  // Detached output and transition canvases do not inherit the document language.
  // Set it before measuring text so regional CJK glyphs match the preview.
  if (c.canvas.lang !== v.locale) c.canvas.lang = v.locale
  const { p, assets, t } = v
  const [w, h] = sizes[p.ratio]
  const small = Math.min(w, h),
    portrait = h > w,
    wide = w > h
  const caption = captionOf(p, scene, t)
  const font = fonts[p.font]
  const movement = p.motion ? 1 - (1 - progress) ** 2 : 0
  const dark = scene.layout === 'focus'
  const ink = dark || (p.background === 'solid' && onDark(p.color)) ? '#ffffff' : '#111019'
  const bg = artwork(w, h, p.color, p.background)
  const dx = w * 0.042 * movement,
    dy = h * 0.052 * movement
  c.drawImage(bg, -dx, -dy, w + 2 * dx, h + 2 * dy)
  if (dark) box(c, 0, 0, w, h, 0, '#100c26df')
  if (!usesScreenshot(scene)) {
    const ending = scene.layout === 'outro'
    c.save()
    c.translate(w / 2, h / 2)
    const scale = 1 + movement * 0.075
    c.scale(scale, scale)
    const hasTitle = p.logo || p.name
    const hasCaption = caption.trim() && hasTitle
    const size = small * (wide ? 0.216 : 0.202)
    c.font = '500 ' + small * 0.065 + 'px ' + font
    const multiLine =
      !ending && hasCaption && (caption.includes('\n') || c.measureText(caption).width > w * 0.84)
    lockup(c, v, 0, hasCaption ? -small * (multiLine ? 0.128 : 0.079) : 0, size, w * 0.8, ink)
    if (ending && caption.trim() && hasTitle) {
      const color = ink === '#ffffff' ? '#111019' : '#ffffff'
      const pillWidth = Math.min(w * 0.82, small * 0.83)
      box(c, -pillWidth / 2, small * 0.077, pillWidth, small * 0.136, small * 0.068, ink)
      textBlock(c, caption, 0, small * 0.147, pillWidth * 0.86, small * 0.041, font, 600, color, 2)
    } else {
      textBlock(
        c,
        caption,
        0,
        hasTitle ? small * (multiLine ? 0.145 : 0.115) : 0,
        w * 0.84,
        small * 0.065,
        font,
        500,
        ink,
        3,
      )
    }
    c.restore()
    return
  }
  const img = assets.get(p.images[scene.image])
  const side = scene.layout === 'feature' && wide
  const hasText = !!caption.trim()
  const zoom = scene.scale * (1 + movement * 0.08)
  if (img) {
    if (side && hasText) {
      screen(
        c,
        img,
        w * 0.747 + Math.max(0, zoom - 1) * w * 0.265,
        h * 0.5,
        w * 0.53,
        h * 0.84,
        zoom,
      )
    } else {
      const center = hasText ? (portrait ? 0.585 : 0.61) : 0.5
      const focus = scene.layout === 'focus'
      const maxH = hasText ? h * (portrait ? 0.54 : 0.665) : h * 0.85
      const maxW = w * (portrait ? 0.88 : 0.84)
      const scale = zoom * (focus ? 1.24 : 1)
      const scaledHeight = Math.min(maxH, (maxW / img.width) * img.height) * scale
      const minY = hasText ? h * (portrait ? 0.35 : 0.245) : 0
      screen(c, img, w / 2, Math.max(h * center, minY + scaledHeight / 2), maxW, maxH, scale)
    }
  }
  const copy = caption || (!img ? p.name : '')
  if (!img || side) {
    textBlock(
      c,
      copy,
      side && img ? w * 0.242 : w * 0.5,
      h / 2,
      side && img ? w * 0.38 : w * 0.84,
      small * 0.091,
      font,
      700,
      ink,
      5,
    )
  } else if (hasText) {
    textBlock(
      c,
      copy,
      w / 2,
      h * (portrait ? 0.217 : 0.132),
      w * 0.86,
      small * (portrait ? 0.084 : 0.072),
      font,
      650,
      ink,
      portrait ? 4 : 2,
    )
  }
}

let buffer: Ctx | undefined
export function draw(c: Ctx, v: Video, time: number, only?: Scene) {
  const { p } = v
  const [w, h] = sizes[p.ratio]
  c.save()
  c.scale(c.canvas.width / w, c.canvas.height / h)
  c.imageSmoothingQuality = 'high'
  if (only) compose(c, v, only, 0.35)
  else {
    const { clip, next, progress, mix } = frameAt(p, time)
    compose(c, v, clip.scene, progress)
    if (next && mix > 0) {
      const kind = clip.scene.transition
      if (kind === 'slide') c.translate((1 - mix) * w, 0)
      else c.globalAlpha = mix
      if (kind === 'zoom') {
        const scale = 1 + (1 - mix) * 0.22
        c.translate((-w * (scale - 1)) / 2, (-h * (scale - 1)) / 2)
        c.scale(scale, scale)
      }
      // Blend the whole incoming shot as one opaque layer.
      if (!buffer || buffer.canvas.width !== w || buffer.canvas.height !== h) buffer = surface(w, h)
      const incoming = buffer
      compose(incoming, v, next.scene, 0)
      c.drawImage(incoming.canvas, 0, 0)
    }
  }
  c.restore()
}
