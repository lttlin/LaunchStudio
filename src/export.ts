import {
  BufferTarget,
  CanvasSource,
  Output,
  Mp4OutputFormat,
  WebMOutputFormat,
  canEncodeVideo,
} from 'mediabunny'
import { draw, type Video } from './render/video.ts'
import { surface } from './render/art.ts'
import { fps, sizes } from './project.ts'

export async function encode(video: Video, signal: AbortSignal, report: (n: number) => void) {
  const [width, height] = sizes[video.p.ratio]
  const options = { width, height, frameRate: fps, bitrate: 5_000_000 }
  const codec = (await canEncodeVideo('avc', options))
    ? 'avc'
    : (await canEncodeVideo('vp9', options))
      ? 'vp9'
      : null
  if (!codec) throw new Error('unsupported')
  const mp4 = codec === 'avc'
  const out = new Output({
    format: mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
    target: new BufferTarget(),
  })
  const c = surface(width, height)
  const input = new CanvasSource(c.canvas, { codec, bitrate: options.bitrate })
  out.addVideoTrack(input, { frameRate: fps })
  const frames = video.p.duration * fps
  await out.start()
  try {
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted()
      draw(c, video, i / fps)
      await input.add(i / fps, 1 / fps)
      if (i % 6 === 0) {
        report((i + 1) / frames)
        await new Promise((resolve) => setTimeout(resolve, 0))
      }
    }
    input.close()
    await out.finalize()
    const ext = mp4 ? 'mp4' : 'webm'
    return { blob: new Blob([out.target.buffer!], { type: 'video/' + ext }), ext }
  } catch (error) {
    await out.cancel()
    throw error
  }
}
