import assert from 'node:assert/strict'
import { test } from 'node:test'
import { advancePreview, followScene } from '../src/preview.ts'
import { frameAt, newProject, retime, timeline } from '../src/project.ts'

test('preview wraps at the scene boundary and keeps fractional overshoot across missed frames', () => {
  assert.equal(advancePreview(5.75, 0.25, 3, 6, true), 3)
  assert.equal(advancePreview(5.75, 9.5, 3, 6, true), 3.25)
  assert.equal(advancePreview(3, -0.001, 3, 6, true), 3)
  assert.equal(advancePreview(14.75, 0.5, 0, 15, true), 0.25)
  assert.equal(advancePreview(14.75, 0.5, 0, 15, false), 15)
  // Starting again from a paused endpoint should stay in the final shot.
  assert.equal(advancePreview(15, 0, 12, 15, true), 12)
})

test('a short or fractional loop never changes the active scene, including its outgoing transition', () => {
  const p = newProject()
  p.duration = 7
  p.scenes = retime(p, 2, 0.5)
  for (const [index, clip] of timeline(p).entries()) {
    const { start, end } = clip
    let time = start
    for (const delta of [0.015, 0.3, 1 / 30, 7200, 0.7, 11.3]) {
      time = advancePreview(time, delta, start, end, true)
      assert.equal(frameAt(p, time).index, index)
    }
    if (index < p.scenes.length - 1) {
      const result = frameAt(p, advancePreview(end - 0.1, 0.05, start, end, true))
      assert.equal(result.index, index)
      assert.ok(result.mix > 0)
    }
  }
})

test('preview follows scene identity through moves, retiming, removal and single-scene projects', () => {
  const p = newProject()
  const last = p.scenes.pop()!
  assert.equal(followScene(p, last.id, 0.5), undefined)
  p.scenes.unshift(last)
  assert.equal(followScene(p, last.id, 1), 0)
  p.scenes = retime(p, 0, 0.5)
  assert.equal(followScene(p, last.id, 0.5), 0.25)
  p.scenes = [last]
  assert.equal(followScene(p, last.id, 1), 15)
  assert.equal(advancePreview(14, 2, 0, 15, true), 1)
})
