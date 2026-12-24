import { frameAt, sizes, type Scene } from './project.ts'
import { surface } from './render/art.ts'
import { draw, type Video } from './render/video.ts'

export const coverFilename = 'LaunchStudio-cover.png'

// A missing optional image is valid for a text-only shot. A referenced image
// that has not decoded yet must never silently disappear from a cover.
export function frameReady({ p, assets }: Video, time: number) {
  const { clip, next, mix } = frameAt(p, time)
  function ready(scene: Scene) {
    const title = scene.layout === 'intro' || scene.layout === 'outro'
    const key = title ? p.logo : p.images[scene.image]
    if (!key) return title || p.images.length === 0
    const image = assets.get(key)
    if (!image || !image.width || !image.height) return false
    return (
      !('complete' in image) ||
      (image.complete && image.naturalWidth > 0 && image.naturalHeight > 0)
    )
  }
  return ready(clip.scene) && (!mix || !next || ready(next.scene))
}

export function renderCover(video: Video, time: number) {
  // Draw synchronously on a private surface, before playback can advance.
  // Use the exact preview time, including the endpoint and partial transitions.
  const [width, height] = sizes[video.p.ratio]
  const context = surface(width, height)
  draw(context, video, time)
  return new Promise<Blob>((resolve, reject) => {
    context.canvas.toBlob((blob) => {
      if (blob?.size && blob.type === 'image/png') resolve(blob)
      else reject(new Error('PNG encoding failed'))
    }, 'image/png')
  })
}

export function downloadCover(url: string) {
  const link = document.createElement('a')
  if (!('download' in link)) return false
  try {
    link.download = coverFilename
    link.href = url
    document.body.append(link)
    link.click()
    return true
  } catch {
    return false
  } finally {
    link.remove()
  }
}
