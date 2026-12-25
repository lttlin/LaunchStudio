import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkCover } from './covers.mjs'

export async function touchLoop(page, t) {
  const loop = page.getByRole('button', { name: t.loopScene, exact: true })
  assert.equal(await loop.getAttribute('aria-pressed'), 'false')
  await loop.tap()
  assert.equal(await loop.getAttribute('title'), t.exitSceneLoop)
  await page.getByRole('button', { name: t.pause, exact: true }).tap()
  await page.locator('.clip').nth(1).tap()
  assert.match(await page.locator('.loop-range').innerText(), /00:03\.00 – 00:06\.00/)
  assert.ok(
    await page.locator('.timeline-title').evaluate((title) => {
      const box = (s) => title.querySelector(s).getBoundingClientRect()
      const range = box('.loop-range')
      return (
        title.scrollWidth <= title.clientWidth &&
        range.left >= 0 &&
        range.right < box('.add').left &&
        range.bottom <= title.getBoundingClientRect().bottom
      )
    }),
  )
  await loop.tap()
  await page.locator('.clip').first().tap()
  await page.getByRole('button', { name: t.product, exact: true }).tap()
}

async function backup(page) {
  await page.locator('.project-label').click()
  await page.getByRole('button', { name: 'Save project file' }).click()
  await page.locator('.used-only input').check()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('dialog a[download="LaunchStudio-share.launchstudio"]').click(),
  ])
  await page.keyboard.press('Escape')
  return readFileSync(await file.path())
}

export async function sceneLoop(studio, folder, exportFile) {
  const page = await studio(['en'])
  const button = (name) => page.getByRole('button', { name, exact: true })
  const loop = page.locator('.scene-loop')
  const full = page.locator('.video-loop')
  const range = page.locator('.loop-range')
  const ruler = page.locator('.ruler')
  const shot = (i) => page.locator('.clip').nth(i)
  const time = async () => Number(await ruler.getAttribute('aria-valuenow'))
  const pressed = (el) => el.getAttribute('aria-pressed')
  await page.locator('.saved').waitFor()
  const before = await backup(page)
  // Track actual outstanding frame requests. Repeated play, pause and speed
  // changes must not leave even one extra playback callback behind.
  await page.evaluate(() => {
    const request = window.requestAnimationFrame
    const cancel = window.cancelAnimationFrame
    const pending = new Set()
    window.frameCount = () => pending.size
    window.requestAnimationFrame = (fn) => {
      const id = request((time) => {
        pending.delete(id)
        fn(time)
      })
      pending.add(id)
      return id
    }
    window.cancelAnimationFrame = (id) => {
      pending.delete(id)
      cancel(id)
    }
    window.writes = 0
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      window.writes++
      return put.apply(this, args)
    }
  })
  const pending = () => page.evaluate(() => window.frameCount())
  await shot(1).press('Enter')
  await full.click()
  for (let i = 0; i < 3; i++) {
    await loop.press('Space')
    assert.equal(await pending(), 1)
    assert.equal(await pressed(full), 'false')
    assert.ok(await loop.evaluate((el) => el === document.activeElement))
    await loop.press('Enter')
    assert.equal(await pending(), 0)
  }
  await shot(1).click()
  await loop.press('Enter')
  await page.locator('.settings select').selectOption('2')
  await page.waitForFunction(
    () => {
      const at = Number(document.querySelector('.ruler').ariaValueNow)
      if (window.lastTime - at > 1) window.passes = (window.passes || 0) + 1
      window.lastTime = at
      if (at < 3 || at > 6 || !document.querySelectorAll('.clip')[1].matches('[aria-pressed=true]'))
        throw Error('Playback escaped scene 02')
      return window.passes >= 2
    },
    undefined,
    { polling: 25 },
  )
  assert.equal(await pending(), 1)
  await checkCover(page, folder, 'scene-loop-playing')
  await shot(2).click()
  assert.equal(await range.textContent(), 'Scene 03 · 00:06.00 – 00:09.00')
  await ruler.press('Space')
  assert.equal(await pending(), 0)
  await ruler.press('Space')
  assert.equal(await pending(), 1)
  const box = await ruler.boundingBox()
  await page.mouse.move(box.x + box.width * 0.5, box.y + 10)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.7, box.y + 10, { steps: 5 })
  await page.mouse.up()
  assert.equal(await pending(), 0)
  assert.ok(Math.abs((await time()) - 10.5) < 0.03)
  assert.equal(await range.textContent(), 'Scene 04 · 00:09.00 – 00:12.00')
  await ruler.press('End')
  assert.equal(await time(), 15)
  await checkCover(page, folder, 'scene-loop-end')
  await button('Play').click()
  assert.ok((await time()) >= 12)
  await button('Pause').click()
  await button('Expand preview').click()
  assert.equal(await page.locator('.expanded .scene-loop').count(), 1)
  await loop.press('Escape')
  assert.ok(await button('Expand preview').evaluate((el) => el === document.activeElement))
  await page.locator('.joint .icon').first().press('Enter')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.joint.open').count(), 0)
  assert.equal(await pressed(loop), 'true')
  await page.locator('.language select').selectOption('zh-Hans')
  assert.match(await range.textContent(), /镜头 05/)
  await page.locator('.language select').selectOption('en')
  assert.deepEqual(await backup(page), before)
  assert.equal(await page.evaluate(() => window.writes), 0)
  assert.ok(await button('Undo').isDisabled())
  await loop.press('Escape')
  assert.equal(await pressed(loop), 'false')
  assert.equal(await page.locator('.loop-band').count(), 0)

  await shot(1).click()
  await loop.click()
  await button('Move later').click()
  assert.equal(await pending(), 0)
  assert.equal(await range.textContent(), 'Scene 03 · 00:06.00 – 00:09.00')
  await button('Undo').click()
  assert.equal(await range.textContent(), 'Scene 02 · 00:03.00 – 00:06.00')
  await button('Redo').click()
  await page.getByRole('slider', { name: 'Duration', exact: true }).press('Home')
  assert.equal(await range.textContent(), 'Scene 03 · 00:07.25 – 00:07.75')
  await page.locator('.toolbar select').nth(1).selectOption('7')
  assert.equal(await range.textContent(), 'Scene 03 · 00:03.25 – 00:03.75')
  await page.locator('.toolbar select').nth(1).selectOption('30')
  assert.equal(await pressed(shot(2)), 'true')
  assert.ok((await time()) > 7)
  await exportFile(page, 7, '16:9', 'scene-loop')
  assert.equal(await pressed(loop), 'true')
  await button('Delete scene').click()
  assert.equal(await pressed(loop), 'false')
  await button('Undo').click()
  await loop.click()
  await full.click()
  assert.equal(await pressed(loop), 'false')
  assert.equal(await pressed(full), 'true')
  await loop.click()
  await page.locator('.project-label').click()
  await button('New project').click()
  await page.locator('dialog .primary').click()
  assert.equal(await pressed(loop), 'false')
  assert.ok(await loop.isDisabled())
  await page.getByRole('textbox', { name: 'Product name' }).fill('Aster')
  assert.ok(await loop.isEnabled())
  await loop.click()
  await button('Undo').click()
  assert.equal(await pressed(loop), 'false')
  assert.ok(await loop.isDisabled())
  assert.equal(await pending(), 0)
  await page.close()
  console.log('Scene looping, keyboard, scrubbing, timing edits and preview-only state passed.')
}
