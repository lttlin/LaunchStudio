import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Capture the actual preview at the click, including during playback. Compare
// decoded pixels instead of PNG file bytes, which can differ between encoders.
export async function checkCover(page, folder, label) {
  const trigger = page.locator('.cover-trigger')
  const before = await page.evaluate(() => {
    const canvas = document.querySelector('.screen canvas')
    document.querySelector('.cover-trigger').addEventListener(
      'click',
      () => {
        window.coverPixels = canvas
          .getContext('2d')
          .getImageData(0, 0, canvas.width, canvas.height).data
      },
      { once: true },
    )
    return [canvas.width, canvas.height]
  })
  const [file] = await Promise.all([page.waitForEvent('download'), trigger.click()])
  assert.equal(file.suggestedFilename(), 'LaunchStudio-cover.png')
  const path = folder + '/cover-' + label + '.png'
  await file.saveAs(path)
  const png = readFileSync(path)
  assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a')
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], before)
  const differences = await page.evaluate(async (data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const c = canvas.getContext('2d')
    c.drawImage(bitmap, 0, 0)
    bitmap.close()
    const pixels = c.getImageData(0, 0, canvas.width, canvas.height).data
    // A compositor can round an interpolated color one level up or down.
    let maxError = 0
    for (let i = 0; i < pixels.length; i++) {
      maxError = Math.max(maxError, Math.abs(pixels[i] - window.coverPixels[i]))
    }
    delete window.coverPixels
    return maxError
  }, png.toString('base64'))
  assert.ok(differences <= 1, label + ' differs from preview by ' + differences)
  await page.locator('.cover-notice .icon').click()
  console.log('PNG', label, before.join('x'), 'matches preview')
}

export async function covers(studio, folder, t) {
  const page = await studio(['en-US'])
  const trigger = page.locator('.cover-trigger')
  const notice = page.locator('.cover-notice')
  const ruler = page.locator('.ruler')
  const shot = page.locator('.clip')
  const ratio = page.locator('.toolbar select').first()
  const state = () =>
    page.evaluate(() => [
      document.querySelector('.ruler').ariaValueNow,
      document.querySelector('.project-label').textContent,
      document.querySelector('nav [aria-pressed=true]').textContent,
      document.querySelector('.clip[aria-pressed=true]').textContent,
      ...Array.from(document.querySelectorAll('.history button'), (el) => el.disabled),
      ...Array.from(document.querySelectorAll('select'), (el) => el.value),
      window.writes,
    ])
  await page.locator('.saved').waitFor()
  await page.evaluate(() => {
    window.writes = 0
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      window.writes++
      return put.apply(this, args)
    }
  })
  const traffic = []
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) traffic.push(req.url())
  })
  for (const [value, w, h] of [
    ['16:9', 1280, 720],
    ['9:16', 720, 1280],
    ['1:1', 1080, 1080],
  ]) {
    await ratio.selectOption(value)
    await page.locator('.saved').waitFor()
    const prefix = value.replace(':', 'x')
    for (const [point, n] of [
      ['first', 0],
      ['dissolve', 1],
      ['slide', 2],
      ['zoom', 3],
      ['end', 5],
    ]) {
      if (n === 0 || n === 5) await ruler.press(n ? 'End' : 'Home')
      else {
        await shot.nth(n).click()
        for (let i = 0; i < 3; i++) await ruler.press('ArrowLeft')
      }
      const initial = await state()
      assert.equal(Number(initial[0]), n === 5 ? 15 : n === 0 ? 0 : n * 3 - 0.3)
      assert.deepEqual(await page.locator('.screen canvas').evaluate((c) => [c.width, c.height]), [
        w,
        h,
      ])
      await checkCover(page, folder, prefix + '-' + point)
      assert.deepEqual(await state(), initial)
    }
  }
  await ruler.press('Home')
  await page.getByRole('button', { name: t.play, exact: true }).click()
  await page.waitForFunction(() => Number(document.querySelector('.ruler').ariaValueNow) > 0.1)
  await checkCover(page, folder, 'playing')
  await page.getByRole('button', { name: t.pause, exact: true }).click()
  assert.deepEqual(traffic, [])

  // Delay encoding, then edit the project. No stale result may download.
  const files = []
  page.on('download', (d) => files.push(d))
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
      HTMLCanvasElement.prototype.toBlob = encode
      encode.call(
        this,
        (blob) => {
          window.finishPNG = () => callback(blob)
        },
        ...args,
      )
    }
  })
  await trigger.click()
  await page.waitForFunction(() => !!window.finishPNG)
  assert.equal(await trigger.isDisabled(), true)
  await ratio.selectOption('16:9')
  assert.equal(await notice.locator('strong').textContent(), t.coverChanged)
  await page.evaluate(() => window.finishPNG())
  await page.locator('.saved').waitFor()
  assert.equal(await notice.locator('a').count(), 0)
  assert.equal(files.length, 0)

  // A null encoder result is recoverable. A failed automatic click leaves
  // the exact same file accessible via a user-initiated native link.
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (callback) {
      HTMLCanvasElement.prototype.toBlob = encode
      callback(null)
    }
  })
  await trigger.click()
  assert.equal(await notice.locator('strong').textContent(), t.coverError)
  await page.evaluate(() => {
    const click = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function () {
      HTMLAnchorElement.prototype.click = click
      throw new Error('Synthetic download refusal')
    }
  })
  await notice.getByRole('button', { name: t.retry }).click()
  await notice.locator('a').waitFor()
  assert.equal(await notice.locator('strong').textContent(), t.coverBlocked)
  const [manual] = await Promise.all([page.waitForEvent('download'), notice.locator('a').click()])
  assert.equal(manual.suggestedFilename(), 'LaunchStudio-cover.png')
  assert.equal(await manual.failure(), null)
  assert.equal(files.length, 1)
  await notice.locator('.icon').click()

  // A still decoding upload must not cause an export of the previous logo.
  await page.getByRole('button', { name: t.product, exact: true }).click()
  await page.evaluate(() => {
    const decode = window.createImageBitmap
    window.createImageBitmap = (...args) =>
      new Promise((resolve) => {
        window.finishLogo = () => {
          window.createImageBitmap = decode
          resolve(decode(...args))
        }
      })
  })
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({
      name: 'synthetic.png',
      mimeType: 'image/png',
      buffer: readFileSync(folder + '/cover-16x9-first.png'),
    })
  await page.waitForFunction(() => !!window.finishLogo)
  assert.equal(await trigger.isDisabled(), true)
  assert.equal(await trigger.getAttribute('aria-label'), t.coverWaiting)
  await page.evaluate(() => window.finishLogo())
  await page.waitForFunction(() => !document.querySelector('.cover-trigger').disabled)
  await ruler.press('Home')
  await checkCover(page, folder, 'after-upload')
  await page.close()
  console.log('PNG frame timing, edit cancellation, pending assets and download recovery passed.')
}
