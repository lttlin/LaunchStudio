import { timeline, type Project } from './project.ts'

// Preview ranges are half-open, like frameAt(). Keep the overshoot even
// when a background tab misses several passes of a short shot.
export function advancePreview(
  time: number,
  elapsed: number,
  start: number,
  end: number,
  repeat: boolean,
) {
  const next = time + Math.max(0, elapsed)
  if (next < end) return next
  if (!repeat) return end
  const wrapped = start + ((next - end) % (end - start))
  return wrapped < end ? wrapped : start
}

// Preserve the selected shot across reordering, length changes and undo.
// A missing ID means that the selection no longer exists in this project.
export function followScene(project: Project, id: string, progress: number) {
  const clip = timeline(project).find((item) => item.scene.id === id)
  if (!clip) return
  const time = clip.start + progress * clip.length
  // Only the last shot owns its endpoint. If undo moved it earlier, restart
  // there instead of silently selecting its new neighbour.
  if (time >= clip.end) return clip.end === project.duration ? clip.end : clip.start
  return time
}
