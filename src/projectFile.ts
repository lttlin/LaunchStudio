import {
  backgrounds,
  layouts,
  lengths,
  maxImages,
  maxScenes,
  sizes,
  timeline,
  transitions,
  typefaces,
  usesScreenshot,
  type Project,
  type Scene,
} from './project.ts'

// Includes the base64 data. Check before reading an arbitrary local file into memory.
export const projectLimit = 128 * 1024 * 1024

function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new Error('invalidProject')
}

function record(value: unknown): asserts value is Record<string, unknown> {
  requireValid(value && typeof value === 'object' && !Array.isArray(value))
}

function member<T extends string | number>(value: unknown, choices: readonly T[]) {
  const item = choices.find((choice) => choice === value)
  requireValid(item !== undefined)
  return item
}

function text(value: unknown, limit: number) {
  requireValid(typeof value === 'string' && value.length <= limit)
  return value
}

function optional(value: unknown, limit: number) {
  return value === undefined ? undefined : text(value, limit)
}

// prepare() stores canvas PNG or WebP. Never pass a URL from a backup to an
// image element without first checking its type, header and pixel budget.
function image(value: unknown, logo: boolean) {
  const src = text(value, (logo ? 6 : 32) * 1024 * 1024)
  if (logo ? src === '' || src === 'orbit' : /^demo[0-2]$/.test(src)) return src
  const prefix = /^data:image\/(png|webp);base64,/.exec(src)
  requireValid(prefix)
  const data = src.slice(prefix[0].length)
  requireValid(data.length >= 44 && data.length % 4 === 0 && !/[^A-Za-z0-9+/=]/.test(data))
  const bytes = atob(data.slice(0, 40))
  const header = new DataView(Uint8Array.from(bytes, (c) => c.charCodeAt(0)).buffer)
  let w: number, h: number
  if (prefix[1] === 'png') {
    requireValid(bytes.startsWith('\x89PNG\r\n\x1a\n') && bytes.slice(12, 16) === 'IHDR')
    w = header.getUint32(16)
    h = header.getUint32(20)
  } else {
    requireValid(bytes.startsWith('RIFF') && bytes.slice(8, 12) === 'WEBP')
    const kind = bytes.slice(12, 16)
    if (kind === 'VP8X') {
      requireValid(!(header.getUint8(20) & 2)) // Single still image
      w = 1 + (header.getUint32(24, true) & 0xffffff)
      h = 1 + (header.getUint32(26, true) >>> 8)
    } else if (kind === 'VP8L') {
      requireValid(header.getUint8(20) === 0x2f)
      const bits = header.getUint32(21, true)
      w = 1 + (bits & 0x3fff)
      h = 1 + ((bits >>> 14) & 0x3fff)
    } else {
      requireValid(kind === 'VP8 ' && bytes.slice(23, 26) === '\x9d\x01\x2a')
      w = header.getUint16(26, true) & 0x3fff
      h = header.getUint16(28, true) & 0x3fff
    }
  }
  requireValid(w > 0 && h > 0 && Math.max(w, h) <= (logo ? 1000 : 2400))
  return src
}

function scene(value: unknown): Scene {
  record(value)
  const { id, weight, scale, image } = value
  requireValid(typeof id === 'string' && /^\d{1,10}(-\d{1,10}){3}$/.test(id))
  requireValid(typeof weight === 'number' && weight > 0 && weight <= 30)
  requireValid(typeof scale === 'number' && scale >= 0.5 && scale <= 1.6)
  requireValid(
    typeof image === 'number' && Number.isInteger(image) && image >= 0 && image < maxImages,
  )
  return {
    id,
    weight,
    scale,
    image,
    layout: member(value.layout, layouts),
    transition: member(value.transition, transitions),
    caption: optional(value.caption, 120),
  }
}

// Reconstruct the public fields on both paths. Never serialize editor state,
// URL inputs, filenames, language settings or undo history.
export function projectFields(value: unknown): Project {
  record(value)
  const { color, demo, motion, ratio, images, scenes } = value
  requireValid(typeof demo === 'boolean' && typeof motion === 'boolean')
  requireValid(typeof ratio === 'string' && Object.hasOwn(sizes, ratio))
  requireValid(typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color))
  requireValid(Array.isArray(images) && images.length <= maxImages)
  requireValid(Array.isArray(scenes) && scenes.length >= 1 && scenes.length <= maxScenes)
  const result: Project = {
    demo,
    motion,
    color,
    name: text(value.name, 48),
    title: optional(value.title, 64),
    tagline: optional(value.tagline, 120),
    logo: image(value.logo, true),
    images: images.map((src) => image(src, false)),
    scenes: scenes.map(scene),
    duration: member(value.duration, lengths),
    ratio: ratio as Project['ratio'],
    background: member(value.background, backgrounds),
    font: member(value.font, typefaces),
  }
  requireValid(new Set(result.scenes.map((s) => s.id)).size === scenes.length)
  requireValid(timeline(result).every((clip) => clip.length >= 0.49999))
  return result
}

// Count library slots, not shots. Title shots can retain an old image index
// even though the renderer only uses the logo there.
export function usedAssets(project: Project) {
  const shots = project.scenes.filter(usesScreenshot)
  const indices = project.images.flatMap((_, i) => (shots.some((s) => s.image === i) ? [i] : []))
  const logo = !!project.logo && shots.length < project.scenes.length
  return { indices, logo }
}

export function projectFile(project: Project, usedOnly = false) {
  // projectFields reconstructs every scene, so remapping cannot change the
  // editor, its undo stack or the object queued for autosave.
  const copy = projectFields(project)
  if (usedOnly) {
    const { indices, logo } = usedAssets(copy)
    copy.images = indices.map((i) => copy.images[i])
    if (!logo) copy.logo = ''
    for (const shot of copy.scenes) {
      const slot = indices.indexOf(shot.image)
      // A missing screenshot must stay missing instead of picking up another
      // shot's image. An unused title slot can safely reset to the first one.
      shot.image = slot >= 0 ? slot : usesScreenshot(shot) ? copy.images.length : 0
    }
  }
  const data = { format: 'LaunchStudio', version: 1, project: copy }
  const file = new Blob([JSON.stringify(data)], { type: 'application/json' })
  if (file.size > projectLimit) throw new Error('projectTooLarge')
  return file
}

export async function openProjectFile(file: Blob) {
  if (file.size > projectLimit) throw new Error('projectTooLarge')
  const data: unknown = JSON.parse(await file.text())
  record(data)
  requireValid(data.format === 'LaunchStudio' && data.version === 1)
  return projectFields(data.project)
}
