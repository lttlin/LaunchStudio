import { test } from 'node:test'
import assert from 'node:assert/strict'
import { coverFilename, frameReady } from '../src/cover.ts'
import { translator } from '../src/i18n.ts'
import { frameAt, newProject, retime } from '../src/project.ts'
import type { Video } from '../src/render/video.ts'

const canvas = { width: 120, height: 60 } as HTMLCanvasElement
function fixture(): Video {
  return { p: newProject(), assets: new Map(), t: translator('en'), locale: 'en' }
}

test('a cover needs only the images drawn at this time, including both sides of a transition', () => {
  const video = fixture()
  const { p, assets } = video
  assert.equal(frameReady(video, 0), false)
  assets.set(p.logo, canvas)
  assert.equal(frameReady(video, 0), true)
  assert.equal(frameReady(video, p.duration), true)
  assert.equal(frameReady(video, 2.8), false)
  p.scenes[0].transition = 'cut'
  assert.equal(frameReady(video, 2.8), true)
  assert.equal(frameReady(video, 3), false)
  assets.set(p.images[0], canvas)
  assert.equal(frameReady(video, 3), true)
  assert.equal(frameReady(video, 5.8), false)
  assets.set(p.images[1], canvas)
  assert.equal(frameReady(video, 5.8), true)
  assert.equal(frameReady(video, 8.8), false)
  p.scenes = retime(p, 2, 5)
  assert.equal(frameAt(p, 8.8).mix, 0)
  assert.equal(frameReady(video, 8.8), true)
})

test('pending or failed images and empty canvases are unavailable', () => {
  const video = fixture()
  const { p, assets } = video
  const image = { width: 45, height: 45, complete: false, naturalWidth: 45, naturalHeight: 45 }
  assets.set(p.logo, image as HTMLImageElement)
  assert.equal(frameReady(video, 0), false)
  image.complete = true
  assert.equal(frameReady(video, 0), true)
  image.naturalWidth = 0
  assert.equal(frameReady(video, 0), false)
  assets.set(p.logo, { width: 0, height: 0 } as HTMLCanvasElement)
  assert.equal(frameReady(video, 0), false)
})

test('text-only projects need no assets and never supply the download filename', () => {
  const p = newProject(false)
  p.name = 'Sample'
  const video = { ...fixture(), p }
  for (const t of [0, 2.75, 3, 6, 8.9, 11, p.duration]) assert.equal(frameReady(video, t), true)
  assert.equal(coverFilename, 'LaunchStudio-cover.png')
})
