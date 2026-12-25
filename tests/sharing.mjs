import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkCover } from './covers.mjs'

async function menu(page, name) {
  await page.locator('.project-label').click()
  await page.getByRole('button', { name, exact: true }).click()
}

async function download(page, compact) {
  const name = compact ? 'LaunchStudio-share.launchstudio' : 'LaunchStudio.launchstudio'
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('dialog a[download="' + name + '"]').click(),
  ])
  assert.equal(file.suggestedFilename(), name)
  return readFileSync(await file.path())
}

async function open(page, buffer) {
  await menu(page, 'Open project')
  await page.locator('dialog input[type=file]').setInputFiles({
    name: 'copy.launchstudio',
    mimeType: 'application/json',
    buffer,
  })
  await page.locator('dialog .primary').click()
  await page.locator('dialog').waitFor({ state: 'detached' })
}

async function transition(page, index, reference) {
  await page.locator('.clip').nth(index).click()
  await page.locator('.ruler').press('ArrowLeft')
  await page.locator('.ruler').press('ArrowLeft')
  const preview = page.locator('.screen canvas')
  if (!reference) return preview.evaluate((canvas) => canvas.toDataURL())
  // As with PNG covers, allow one level of compositor rounding on an
  // interpolated channel. Check dimensions and every decoded pixel.
  const error = await preview.evaluate(async (canvas, src) => {
    const image = new Image()
    image.src = src
    await image.decode()
    const { width, height } = canvas
    if (image.width !== width || image.height !== height) throw Error('Frame size changed')
    const original = document.createElement('canvas')
    original.width = width
    original.height = height
    original.getContext('2d').drawImage(image, 0, 0)
    const pixels = (c) => c.getContext('2d').getImageData(0, 0, width, height).data
    const a = pixels(original)
    const b = pixels(canvas)
    let max = 0
    for (let i = 0; i < a.length; i++) max = Math.max(max, Math.abs(a[i] - b[i]))
    return max
  }, reference)
  assert.ok(error <= 1, 'transition ' + index + ' differs by ' + error)
}

export async function sharing(studio, folder, exportFile) {
  const page = await studio(['en'])
  const button = (name) => page.getByRole('button', { name, exact: true })
  const toggle = page.getByRole('checkbox', { name: 'Export only used assets' })
  const usage = page.locator('#asset-usage')
  const close = () => page.keyboard.press('Escape')
  await menu(page, 'New project')
  await page.locator('dialog .primary').click()
  await menu(page, 'Save project file')
  await toggle.check()
  assert.match(await usage.innerText(), /0 of 0 used · 0 excluded/)
  const empty = await download(page, true)
  await close()
  await open(page, empty)
  assert.equal(await page.locator('.shot img').count(), 0)
  await page.getByRole('textbox', { name: 'Product name' }).fill('Aster')
  await page.locator('.toolbar select').nth(1).selectOption('7')
  const pngs = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    return ['red', 'green', 'blue', 'pink', 'yellow', 'purple'].map((color, i) => {
      ctx.fillStyle = color
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.fillStyle = 'black'
      ctx.fillRect(15 + i * 35, 40, 28, 70)
      return canvas.toDataURL().split(',')[1]
    })
  })
  const files = pngs.map((data, i) => ({
    name: 'synthetic-' + i + '.png',
    mimeType: 'image/png',
    buffer: Buffer.from(data, 'base64'),
  }))
  await page.locator('input[type=file]').first().setInputFiles(files.pop())
  await page.locator('.logo-image img').waitFor()
  await page.locator('input[type=file][multiple]').setInputFiles(files)
  await page.locator('fieldset .shot img').nth(4).waitFor()
  for (const [shot, image] of [
    [1, 5],
    [2, 2],
    [3, 5],
  ]) {
    await page.locator('.clip').nth(shot).click()
    await button('Screenshot ' + image).click()
  }
  // Compare the same decoded WebP sources in separate browser contexts.
  await page.locator('.saved').waitFor()
  await page.reload()
  await page.locator('fieldset .shot img').nth(4).waitFor()
  const frames = []
  for (const i of [1, 2, 3]) frames.push(await transition(page, i))
  await button('Screenshot 1').click()
  await button('Undo').click()
  await page.locator('.saved').waitFor()
  await page.evaluate(() => {
    window.writes = 0
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      window.writes++
      return put.apply(this, args)
    }
  })
  const time = await page.locator('.ruler').getAttribute('aria-valuenow')
  await menu(page, 'Save project file')
  assert.equal(await toggle.isChecked(), false)
  assert.match(await usage.innerText(), /2 of 5 used · 0 excluded/)
  const full = await download(page, false)
  const { project } = JSON.parse(full)
  assert.equal(project.images.length, 5)
  await toggle.check()
  assert.match(await usage.innerText(), /2 of 5 used · 3 excluded/)
  assert.match(await usage.innerText(), /Logo included/)
  const shared = await download(page, true)
  const data = JSON.parse(shared).project
  assert.ok(shared.length < full.length)
  assert.equal(data.logo, project.logo)
  assert.deepEqual(data.images, [project.images[1], project.images[4]])
  assert.deepEqual(
    data.scenes.map((s) => s.image),
    [0, 1, 0, 1, 0],
  )
  for (const i of [0, 2, 3]) assert.ok(!shared.includes(project.images[i].split(',')[1]))
  assert.doesNotMatch(shared.toString(), /synthetic-/)
  await toggle.uncheck()
  assert.deepEqual(await download(page, false), full)
  // A failed switch must never leave the full backup available under a
  // sharing label. Retrying should restore a correctly scoped download.
  await page.evaluate(() => {
    const create = URL.createObjectURL
    URL.createObjectURL = () => {
      URL.createObjectURL = create
      throw Error('Synthetic file error')
    }
  })
  await toggle.check()
  await page.locator('dialog .error').waitFor()
  assert.equal(await page.locator('dialog a').count(), 0)
  await toggle.uncheck()
  await toggle.check()
  assert.deepEqual(await download(page, true), shared)
  await close()
  await menu(page, 'Save project file')
  assert.equal(await toggle.isChecked(), false)
  await close()
  assert.equal(await page.evaluate(() => window.writes), 0)
  assert.equal(await page.locator('.ruler').getAttribute('aria-valuenow'), time)
  await button('Redo').click()
  assert.equal(await button('Screenshot 1').getAttribute('aria-pressed'), 'true')
  await page.locator('.saved').waitFor()
  await page.reload()
  await page.locator('fieldset .shot img').nth(4).waitFor()
  for (const i of [4, 0]) {
    await page.locator('.clip').nth(i).click()
    await button('Delete scene').click()
  }
  await menu(page, 'Save project file')
  await toggle.check()
  assert.match(await usage.innerText(), /Logo excluded/)
  const noLogo = await download(page, true)
  assert.equal(JSON.parse(noLogo).project.logo, '')
  assert.ok(!noLogo.includes(project.logo.split(',')[1]))
  await page.close()

  const recipient = await studio(['en'])
  await open(recipient, shared)
  assert.equal(await recipient.locator('fieldset .shot img').count(), 2)
  for (const i of [1, 2, 3]) await transition(recipient, i, frames[i - 1])
  await checkCover(recipient, folder, 'shared-transition')
  await exportFile(recipient, 7, '16:9', 'shared')
  await recipient.close()
  console.log('Full backup, selective sharing, autosave, redo and round-trip transitions passed.')
}
