import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newProject, retime, timeline, lengths, sizes, type Ratio } from '../src/project.ts'
import {
  openProjectFile,
  projectFields,
  projectFile,
  projectLimit,
  usedAssets,
} from '../src/projectFile.ts'

test('round trips new and demo projects at every duration and aspect ratio', async () => {
  for (const demo of [false, true]) {
    for (const duration of lengths) {
      for (const ratio of Object.keys(sizes) as Ratio[]) {
        const project = { ...newProject(demo), duration, ratio }
        project.title = '山湖 · 오늘 · 🎬'
        project.tagline = ''
        project.scenes = retime(project, 2, 0.5)
        project.scenes[3].caption = 'El río\n第二幕'
        const copy = await openProjectFile(projectFile(project))
        assert.deepEqual(JSON.parse(JSON.stringify(copy)), JSON.parse(JSON.stringify(project)))
        assert.deepEqual(
          timeline(copy).map((x) => x.length),
          timeline(project).map((x) => x.length),
        )
        assert.equal(copy.scenes[0].caption, undefined)
        assert.equal(copy.tagline, '')
      }
    }
  }
})

test('only the portable project fields survive saving and loading', async () => {
  const project = {
    ...newProject(),
    inputUrl: 'unused-field',
    history: ['past-state'],
    locale: 'ja',
  }
  Object.assign(project.scenes[0], { sourceFile: 'unused-field' })
  const data = JSON.parse(await projectFile(project).text())
  assert.equal(data.version, 1)
  assert.equal(data.format, 'LaunchStudio')
  assert.doesNotMatch(JSON.stringify(data), /unused-field|past-state|locale/)
  data.project.browser = 'extra'
  data.project.scenes[0].path = 'extra'
  const restored = await openProjectFile(new Blob([JSON.stringify(data)]))
  assert.doesNotMatch(JSON.stringify(restored), /extra/)
})

test('checks length before reading and rejects other formats and versions', async () => {
  const oversized = { size: projectLimit + 1, text: () => assert.fail('unexpected read') }
  await assert.rejects(openProjectFile(oversized as unknown as Blob), /projectTooLarge/)
  for (const input of ['{', 'null', '[]', '{}', JSON.stringify(newProject())])
    await assert.rejects(openProjectFile(new Blob([input])))
  for (const [format, version] of [
    ['Other', 1],
    ['LaunchStudio', 2],
    ['LaunchStudio', '1'],
  ])
    await assert.rejects(
      openProjectFile(new Blob([JSON.stringify({ format, version, project: newProject() })])),
    )
})

test('blocks external assets, malformed data and unexpected image sizes', () => {
  const project = newProject()
  const png = Buffer.alloc(40)
  png.write('89504e470d0a1a0a0000000d49484452', 'hex')
  png.writeUInt32BE(2401, 16)
  png.writeUInt32BE(5, 20)
  for (const src of [
    'https://example.org/cover.png',
    'file:///image.png',
    'demo3',
    'data:image/svg+xml,<svg/>',
    'data:image/png;base64,AA==',
    'data:image/png;base64,' + png.toString('base64'),
    'data:image/webp;base64,' + png.toString('base64'),
  ]) {
    assert.throws(() => projectFields({ ...project, logo: src }))
    assert.throws(() => projectFields({ ...project, images: [src] }))
  }
  assert.throws(() => projectFields({ ...project, images: Array(9).fill('demo1') }))
})

test('refuses invalid timing, duplicate scene IDs, choices and out-of-range fields', () => {
  const project = newProject()
  const shot = project.scenes[0]
  for (const patch of [
    { duration: 8 },
    { ratio: 'constructor' },
    { font: null },
    { color: '#x' },
    { motion: 0 },
    { name: 'X'.repeat(49) },
    { title: 7 },
    { scenes: [] },
    { scenes: [shot, shot] },
    { scenes: Array.from({ length: 11 }, () => newProject().scenes[0]) },
  ])
    assert.throws(() => projectFields({ ...project, ...patch }))
  for (const patch of [
    { weight: 0.00001 },
    { weight: Infinity },
    { weight: NaN },
    { image: -1 },
    { image: 1.5 },
    { scale: 2 },
    { caption: 'a'.repeat(121) },
    { layout: 'none' },
    { transition: 'wipe' },
  ]) {
    const scenes = [{ ...shot, ...patch }, ...project.scenes.slice(1)]
    assert.throws(() => projectFields({ ...project, scenes }))
  }
})

test('sharing preserves shot timing and repeated, non-contiguous references without editing the original', async () => {
  const project = newProject()
  project.images = ['demo0', 'demo1', 'demo2']
  const refs = [1, 2, 0, 2, 1]
  project.scenes = retime(project, 2, 4).map((s, i) => ({
    ...s,
    image: refs[i],
    caption: '镜头 ' + i,
    sourceFile: 'discard.png',
  }))
  const before = structuredClone(project)
  const full = await projectFile(project).text()
  assert.deepEqual(usedAssets(project), { indices: [0, 2], logo: true })
  const file = projectFile(project, true)
  const raw = await file.text()
  assert.doesNotMatch(raw, /demo1|discard\.png/)
  const shared = await openProjectFile(file)
  assert.deepEqual(shared.images, ['demo0', 'demo2'])
  assert.deepEqual(
    shared.scenes.map((s) => s.image),
    [0, 1, 0, 1, 0],
  )
  assert.equal(shared.logo, 'orbit')
  for (const i of [1, 2, 3]) {
    assert.equal(shared.images[shared.scenes[i].image], project.images[refs[i]])
  }
  assert.deepEqual(
    timeline(shared).map(({ start, end }) => [start, end]),
    timeline(project).map(({ start, end }) => [start, end]),
  )
  assert.equal(await projectFile(shared, true).text(), raw)
  assert.deepEqual(project, before)
  assert.equal(await projectFile(project).text(), full)
  assert.match(full, /demo1/)
})

test('empty, title-only and screenshot-only projects retain just the assets they draw', async () => {
  const empty = newProject(false)
  assert.deepEqual(usedAssets(empty), { indices: [], logo: false })
  assert.equal(await projectFile(empty, true).text(), await projectFile(empty).text())
  const demo = newProject()
  const titles = { ...demo, scenes: [demo.scenes[0], demo.scenes[4]] }
  const copy = await openProjectFile(projectFile(titles, true))
  assert.equal(copy.logo, demo.logo)
  assert.deepEqual(copy.images, [])
  assert.ok(copy.scenes.every((s) => s.image === 0))
  const screens = { ...demo, scenes: [demo.scenes[2]] }
  const file = projectFile(screens, true)
  assert.doesNotMatch(await file.text(), /"orbit"|demo0|demo2/)
  const screen = await openProjectFile(file)
  assert.equal(screen.logo, '')
  assert.deepEqual(screen.images, ['demo1'])
  assert.equal(screen.scenes[0].image, 0)
  assert.deepEqual(
    await openProjectFile(projectFile(demo, true)),
    await openProjectFile(projectFile(demo)),
  )
})

test('an unresolved screenshot index does not acquire another shot’s image during remapping', async () => {
  const project = newProject()
  project.scenes[2].image = 7
  const shared = await openProjectFile(projectFile(project, true))
  assert.deepEqual(shared.images, ['demo0', 'demo2'])
  assert.equal(shared.images[shared.scenes[2].image], undefined)
})
