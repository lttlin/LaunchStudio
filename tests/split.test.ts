import { test } from 'node:test'
import assert from 'node:assert/strict'
import { frameReady } from '../src/cover.ts'
import { EditHistory } from '../src/history.ts'
import { translations, translator } from '../src/i18n.ts'
import { advancePreview } from '../src/preview.ts'
import {
  alignFrame,
  captionOf,
  fps,
  frameAt,
  lengths,
  maxScenes,
  minSceneSeconds,
  newProject,
  retime,
  sizes,
  timeline,
  transitions,
  type Project,
  type Ratio,
} from '../src/project.ts'
import { openProjectFile, projectFile } from '../src/projectFile.ts'
import type { Video } from '../src/render/video.ts'
import { isSplitShortcut, splitAtPlayhead, splitPlan } from '../src/split.ts'

function cut(project: Project, at: number) {
  const result = splitAtPlayhead(project, at)
  assert.ok(result)
  const copy = { ...project, scenes: result.scenes }
  assert.equal(frameAt(copy, result.at).index, result.selected)
  return copy
}

test('split preview enforces both minimum lengths, the project limit and pending imports', () => {
  const project = newProject()
  for (const time of [-1, 0, 0.499, 2.501, 3, 6, 14.999, 15, 16, NaN, Infinity]) {
    assert.equal(splitPlan(project, time).reason, 'splitEdge')
    assert.equal(splitAtPlayhead(project, time), undefined)
  }
  assert.equal(splitPlan(project, 4.5, true).reason, 'splitWaiting')
  assert.equal(splitAtPlayhead(project, 4.5, true), undefined)
  for (const time of [0.5, 2.5, 3.5, 5.5, 14.5]) {
    const split = cut(project, time)
    assert.ok(timeline(split).every((item) => item.length >= minSceneSeconds))
  }
  const one = { ...project, scenes: retime(project, 0, 1) }
  assert.equal(splitPlan(one, 0.4).reason, 'splitEdge')
  const halves = cut(one, 0.5)
  assert.deepEqual(
    timeline(halves)
      .slice(0, 2)
      .map((item) => item.length),
    [0.5, 0.5],
  )
  assert.equal(splitPlan(halves, 0.25).reason, 'splitShort')
  assert.equal(splitAtPlayhead(halves, 0.25), undefined)
  let full = project
  for (const time of [1.5, 4.5, 7.5, 10.5, 13.5]) full = cut(full, time)
  assert.equal(full.scenes.length, maxScenes)
  assert.equal(splitPlan(full, 0.75).reason, 'maxScenes')
  assert.equal(splitAtPlayhead(full, 0.75), undefined)
})

test('Orbit keeps the outside transitions and restarts scene motion at a hard cut', () => {
  const project = newProject()
  const clip = project.scenes[1]
  Object.assign(clip, { image: 2, scale: 1.39, caption: '計画 · 계획 · Próximo' })
  const original = structuredClone(project)
  const plan = splitPlan(project, 4.5)
  assert.deepEqual([plan.before, plan.after, plan.reason], [1.5, 1.5, null])
  assert.equal(frameAt(project, 4.5).progress, 0.5)
  const copy = cut(project, 4.5)
  assert.deepEqual(project, original)
  assert.deepEqual(
    timeline(copy).map((s) => s.length),
    [3, 1.5, 1.5, 3, 3, 3],
  )
  assert.equal(copy.duration, 15)
  assert.equal(copy.images, project.images)
  const [intro, left, right, next] = copy.scenes
  assert.equal(intro, project.scenes[0])
  assert.equal(next, project.scenes[2])
  assert.notEqual(left.id, right.id)
  assert.deepEqual(left, { ...clip, weight: 0.5, transition: 'cut' })
  assert.deepEqual(right, { ...clip, weight: 0.5, id: right.id })
  assert.equal(new Set(copy.scenes.map((s) => s.id)).size, 6)
  assert.ok(frameAt(copy, 2.9).mix > 0)
  assert.equal(frameAt(copy, 4.49).mix, 0)
  const at = frameAt(copy, 4.5)
  assert.equal(at.progress, 0)
  assert.equal(at.clip.scene, right)
  assert.ok(frameAt(copy, 5.9).mix > 0)
  assert.equal(advancePreview(5.95, 0.25, at.clip.start, at.clip.end, true), 4.7)
  right.caption = 'Changed'
  assert.equal(left.caption, clip.caption)
  assert.equal(left.caption, original.scenes[1].caption)
})

test('non-uniform and single-shot timelines preserve total duration, neighbours and sub-frame placement', () => {
  const project = newProject(false)
  project.scenes = retime(project, 3, 7.9)
  const before = timeline(project)
  const time = before[3].start + 2.1234567
  const copy = cut(project, time)
  const after = timeline(copy)
  assert.equal(alignFrame(time), time)
  assert.ok(Math.abs(after[4].start - time) < 1e-10)
  for (const [i, clip] of before.entries()) {
    if (i === 3) continue
    const other = after[i < 3 ? i : i + 1]
    assert.equal(clip.scene, other.scene)
    assert.ok(Math.abs(other.start - clip.start) < 1e-10)
    assert.ok(Math.abs(other.end - clip.end) < 1e-10)
  }
  const solo = { ...project, scenes: [{ ...project.scenes[0], weight: 30 }] }
  assert.deepEqual(
    timeline(cut(solo, 14.5)).map((c) => c.length),
    [14.5, 0.5],
  )
})

test('every eligible 30 fps cut starts the second scene on the requested video frame', () => {
  let eligible = 0
  for (const duration of lengths) {
    const p = { ...newProject(), duration }
    for (let i = 0; i < duration * fps; i++) {
      const at = i / fps
      const result = splitAtPlayhead(p, at)
      if (!result) continue
      eligible++
      const copy = { ...p, scenes: result.scenes }
      assert.equal(result.at, at)
      assert.equal(frameAt(copy, at).index, result.selected)
      assert.equal(frameAt(copy, (i - 1) / fps).index, result.selected - 1)
    }
  }
  assert.equal(eligible, 1125)
  let stepped = 3
  for (let i = 0; i < 15; i++) stepped = alignFrame(stepped + 0.1)
  assert.equal(stepped, 4.5)
})

test('one undo and redo cross the split at the same loop position, distinct from grouped edits', () => {
  const h = new EditHistory()
  const base = newProject()
  const p = { ...base, name: 'Demo' }
  h.record(base, 'name')
  h.record(p, 'name')
  const result = splitAtPlayhead(p, 4.5)!
  h.record(p, undefined, result.at)
  const copy = { ...p, scenes: result.scenes }
  assert.equal(h.past.length, 2)
  const undo = h.travel(copy, true)!
  assert.equal(undo.project, p)
  assert.equal(undo.splitAt, 4.5)
  const oldClip = frameAt(undo.project, undo.splitAt).clip
  assert.deepEqual([oldClip.start, oldClip.end], [3, 6])
  const redo = h.travel(p, false)!
  assert.equal(redo.project, copy)
  assert.equal(redo.splitAt, 4.5)
  const newClip = frameAt(redo.project, redo.splitAt).clip
  assert.deepEqual([newClip.start, newClip.end], [4.5, 6])
  h.travel(copy, true)
  h.record(p, 'caption')
  assert.equal(h.travel(copy, false), undefined)
  assert.equal(h.travel(copy, true)?.splitAt, undefined)
  assert.equal(h.travel(p, true)?.project, base)
})

test('full and used-only files preserve split content, transitions, PNG readiness and video coverage', async () => {
  const canvas = { width: 12, height: 8 } as HTMLCanvasElement
  const t = translator('en')
  for (const [i, transition] of transitions.entries()) {
    const p = newProject()
    p.ratio = (Object.keys(sizes) as Ratio[])[i % 3]
    p.duration = lengths[i % 3]
    p.scenes[1].transition = transition
    p.scenes[1].caption = i % 2 ? '' : '説明'
    p.scenes[3].image = 0
    const at = p.duration * 0.3
    const split = cut(p, at)
    for (const used of [true, false]) {
      const blob = projectFile(split, used)
      assert.doesNotMatch(await blob.text(), /splitAt|loop|history/)
      const restored = await openProjectFile(blob)
      assert.deepEqual(
        restored.scenes.map((s) => s.id),
        split.scenes.map((s) => s.id),
      )
      assert.equal(restored.ratio, p.ratio)
      assert.equal(restored.duration, p.duration)
      assert.equal(restored.images.length, used ? 2 : 3)
      assert.equal(restored.scenes[1].transition, 'cut')
      assert.equal(restored.scenes[2].transition, transition)
      for (const s of restored.scenes.slice(1, 3)) {
        assert.equal(restored.images[s.image], 'demo0')
        assert.equal(captionOf(restored, s, t), p.scenes[1].caption)
      }
      const video: Video = { p: restored, t, locale: 'en', assets: new Map([['demo0', canvas]]) }
      assert.ok(frameReady(video, at))
      const end = timeline(restored)[2].end
      assert.equal(frameReady(video, end - 0.05), transition === 'cut')
      video.assets.set('demo1', canvas)
      video.assets.set('orbit', canvas)
      for (let f = 0; f < restored.duration * fps; f++) assert.ok(frameReady(video, f / fps))
    }
  }
})

test('split shortcut ignores modifiers, IME, key repeat and prevented events', () => {
  const event = {
    key: 's',
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    metaKey: false,
    repeat: false,
    isComposing: false,
    defaultPrevented: false,
  }
  assert.ok(isSplitShortcut(event))
  assert.equal(isSplitShortcut({ ...event, key: 'x' }), false)
  for (const field of Object.keys(event).slice(1))
    assert.equal(isSplitShortcut({ ...event, [field]: true }), false)
  for (const dict of Object.values(translations)) assert.match(dict.splitDone, /\{n\}/)
})
