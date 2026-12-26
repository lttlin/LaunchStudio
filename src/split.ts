import {
  frameAt,
  maxScenes,
  minSceneSeconds,
  sceneId,
  timeEpsilon,
  timeline,
  type Project,
} from './project.ts'

export function splitPlan(p: Project, time: number, preparing = false) {
  const { clip, index } = frameAt(p, time)
  const before = time - clip.start
  const after = clip.end - time
  const reason = preparing
    ? 'splitWaiting'
    : p.scenes.length >= maxScenes
      ? 'maxScenes'
      : clip.length < 2 * minSceneSeconds - timeEpsilon
        ? 'splitShort'
        : !Number.isFinite(time) || Math.min(before, after) < minSceneSeconds - timeEpsilon
          ? 'splitEdge'
          : null
  return { clip, index, before, after, reason } as const
}

export function splitAtPlayhead(p: Project, time: number, preparing = false) {
  const { clip, index, before, reason } = splitPlan(p, time, preparing)
  if (reason) return
  // Durations are relative weights, even for imported projects. Divide just
  // this weight so unrelated shots keep their timing and identity.
  const { scene } = clip
  const weight = scene.weight * (before / clip.length)
  const scenes = p.scenes.slice()
  scenes.splice(
    index,
    1,
    { ...scene, weight, transition: 'cut' },
    { ...scene, id: sceneId(), weight: scene.weight - weight },
  )
  const selected = index + 1
  // Seek the actual computed boundary, not the rounded value in the UI.
  const at = timeline({ ...p, scenes })[selected].start
  return { scenes, selected, at }
}

export function isSplitShortcut(
  e: Pick<
    KeyboardEvent,
    | 'key'
    | 'repeat'
    | 'metaKey'
    | 'ctrlKey'
    | 'altKey'
    | 'shiftKey'
    | 'isComposing'
    | 'defaultPrevented'
  >,
) {
  return (
    e.key.toLowerCase() === 's' &&
    !e.repeat &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey &&
    !e.shiftKey &&
    !e.isComposing &&
    !e.defaultPrevented
  )
}
