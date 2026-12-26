import type { Translate } from './i18n.ts'

export const sizes = { '16:9': [1280, 720], '9:16': [720, 1280], '1:1': [1080, 1080] } as const
export const lengths = [7, 15, 30] as const
export const layouts = ['intro', 'overview', 'focus', 'feature', 'outro'] as const
export const transitions = ['fade', 'slide', 'zoom', 'cut'] as const
export const backgrounds = ['silk', 'glow', 'solid'] as const
export const typefaces = ['modern', 'editorial', 'mono'] as const
export const palette = ['#B49BFF', '#87BFFF', '#70E3B5', '#FFD369', '#FF916E', '#FA9ECD']
export const fps = 30
export const maxScenes = 10
export const minSceneSeconds = 0.5
export const maxImages = 8
export type Ratio = keyof typeof sizes
export type Layout = (typeof layouts)[number]
export type Transition = (typeof transitions)[number]
export interface Scene {
  id: string
  layout: Layout
  weight: number
  transition: Transition
  caption?: string
  image: number
  scale: number
}
export interface Project {
  demo: boolean
  title?: string
  name: string
  tagline?: string
  color: string
  logo: string
  images: string[]
  duration: (typeof lengths)[number]
  ratio: Ratio
  scenes: Scene[]
  background: (typeof backgrounds)[number]
  font: (typeof typefaces)[number]
  motion: boolean
}

export function usesScreenshot(scene: Scene) {
  return scene.layout !== 'intro' && scene.layout !== 'outro'
}

export function sceneId() {
  return crypto.getRandomValues(new Uint32Array(4)).join('-')
}
export function createScene(layout: Layout, image = 0): Scene {
  return { id: sceneId(), layout, weight: 1, transition: 'fade', image, scale: 1 }
}
export function newProject(demo = true): Project {
  return {
    demo,
    title: undefined,
    tagline: undefined,
    name: demo ? 'Orbit' : '',
    color: palette[0],
    logo: demo ? 'orbit' : '',
    images: demo ? ['demo0', 'demo1', 'demo2'] : [],
    duration: 15,
    ratio: '16:9',
    font: 'modern',
    background: 'silk',
    motion: true,
    scenes: layouts.map((layout, i) => ({
      ...createScene(layout, demo ? Math.max(0, i - 1) % 3 : 0),
      transition: transitions[[0, 1, 2, 1, 0][i]],
    })),
  }
}
export const titleOf = (p: Project, t: Translate) =>
  p.title || (p.name ? p.name + ' ' + t('launch') : t('untitled'))
export const taglineOf = (p: Project, t: Translate) => p.tagline ?? (p.demo ? t('demoTag') : '')
export function captionOf(p: Project, scene: Scene, t: Translate) {
  if (scene.caption !== undefined) return scene.caption
  if (scene.layout === 'intro') return taglineOf(p, t)
  if (scene.layout === 'outro' && p.demo && p.name)
    return t('demoOutro').replace('Orbit', () => p.name)
  if (!p.demo) return scene.layout === 'outro' ? taglineOf(p, t) : ''
  return t(
    (
      {
        overview: 'demoOverview',
        focus: 'demoFocus',
        feature: 'demoFeature',
        outro: 'demoOutro',
      } as const
    )[scene.layout],
  )
}

// The encoder samples i / fps. A division such as 4.500000000000001 must
// not keep frame 135 in the preceding scene. Preserve real sub-frame seeks.
export const timeEpsilon = 1e-9
export function alignFrame(time: number) {
  const sample = Math.round(time * fps) / fps
  return Math.abs(time - sample) < timeEpsilon ? sample : time
}

export function timeline(p: Project) {
  const sum = p.scenes.reduce((n, s) => n + s.weight, 0)
  let cumulative = 0
  return p.scenes.map((scene) => {
    const start = alignFrame((cumulative / sum) * p.duration)
    cumulative += scene.weight
    const end = alignFrame((cumulative / sum) * p.duration)
    return { scene, start, end, length: end - start }
  })
}
export function frameAt(p: Project, time: number) {
  const clips = timeline(p)
  const at = Math.min(Math.max(0, time), p.duration)
  const index = clips.findIndex((c, i) => at < c.end || i === clips.length - 1)
  const clip = clips[index]
  const next = clips[index + 1]
  const window =
    next && clip.scene.transition !== 'cut'
      ? Math.min(0.52, clip.length * 0.34, next.length * 0.34)
      : 0
  const mix = window ? Math.max(0, 1 - (clip.end - at) / window) : 0
  return {
    index,
    clip,
    next,
    progress: (at - clip.start) / clip.length,
    mix: mix * mix * (3 - 2 * mix),
  }
}
// Preserve the total duration and distribute remaining time proportionally.
export function retime(p: Project, index = -1, seconds = 0) {
  if (p.scenes.length === 1) return p.scenes
  const weights = Array<number>(p.scenes.length).fill(0)
  let remaining: number = p.duration
  if (index >= 0) {
    weights[index] = Math.max(
      minSceneSeconds,
      Math.min(seconds, p.duration - minSceneSeconds * (p.scenes.length - 1)),
    )
    remaining -= weights[index]
  }
  // Fix short shots to the minimum, then redistribute across the free shots.
  let free = p.scenes.map((_, i) => i).filter((i) => i !== index)
  while (free.length) {
    const total = free.reduce((n, i) => n + p.scenes[i].weight, 0)
    const shortest = free.filter((i) => (remaining * p.scenes[i].weight) / total < minSceneSeconds)
    if (!shortest.length) {
      for (const i of free) weights[i] = (remaining * p.scenes[i].weight) / total
      break
    }
    for (const i of shortest) {
      weights[i] = minSceneSeconds
      remaining -= minSceneSeconds
    }
    free = free.filter((i) => weights[i] === 0)
  }
  return p.scenes.map((s, i) => ({ ...s, weight: weights[i] }))
}
export function timecode(seconds: number) {
  const n = Math.round(seconds * 100)
  const pad = (x: number) => String(x).padStart(2, '0')
  return '00:' + pad(Math.floor(n / 100)) + '.' + pad(n % 100)
}
