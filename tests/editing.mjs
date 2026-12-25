import assert from 'node:assert/strict'
import { checkCover } from './covers.mjs'

// Hold a real decoded bitmap until the test has made a competing edit.
async function holdDecode(page) {
  await page.evaluate(() => {
    const decode = window.createImageBitmap
    window.createImageBitmap = async (file) => {
      window.createImageBitmap = decode
      const bitmap = await decode(file)
      return new Promise((resolve, reject) => {
        window.releaseImage = (success) => {
          delete window.releaseImage
          if (success) resolve(bitmap)
          else {
            bitmap.close()
            reject(new Error('Synthetic decode failure'))
          }
        }
      })
    }
  })
}

export async function editing(studio, folder) {
  const page = await studio(['en'])
  const button = (name) => page.getByRole('button', { name, exact: true })
  const shot = (index) => page.locator('.clip').nth(index).click()
  const input = page.locator('input[type=file][multiple]')
  const images = page.locator('fieldset .shot img')
  const selected = page.locator('button.shot[aria-pressed=true] img')
  const cover = page.locator('.cover-trigger')
  const ready = () => page.locator('.cover-trigger[aria-busy=false]').waitFor()
  const release = async (success = true) => {
    await page.waitForFunction(() => !!window.releaseImage)
    await page.evaluate((ok) => window.releaseImage(ok), success)
  }
  const colors = await page.evaluate(() => {
    const c = document.createElement('canvas')
    const ctx = c.getContext('2d')
    return ['red', 'green', 'blue'].map((color) => {
      ctx.fillStyle = color
      ctx.fillRect(0, 0, c.width, c.height)
      return c.toDataURL().split(',')[1]
    })
  })
  const [red, green, blue] = colors.map((data, i) => ({
    name: i + '.png',
    mimeType: 'image/png',
    buffer: Buffer.from(data, 'base64'),
  }))

  // A second drop during the file picker batch must not disappear or merge
  // into the same undo step.
  await holdDecode(page)
  await input.setInputFiles([red, green])
  await page.waitForFunction(() => !!window.releaseImage)
  await page.locator('fieldset .shots').evaluate((el, data) => {
    const transfer = new DataTransfer()
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
    transfer.items.add(new File([bytes], 'blue.png', { type: 'image/png' }))
    el.dispatchEvent(
      new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }),
    )
  }, colors[2])
  assert.ok(await cover.isDisabled())
  await release()
  await ready()
  const saved = await images.evaluateAll((els) => els.map((el) => el.src))
  assert.equal(saved.length, 3)
  assert.ok(saved.every((src) => src.startsWith('data:image/')))
  assert.equal(new Set(saved).size, 3)
  await button('Undo').click()
  assert.deepEqual(await images.evaluateAll((els) => els.map((el) => el.src)), saved.slice(0, 2))
  await shot(3)
  await button('Screenshot 2').click()
  await button('Product').click()
  await input.setInputFiles(blue)
  await ready()
  await shot(3)
  assert.equal(await selected.getAttribute('src'), saved[1])
  await checkCover(page, folder, 'manual-image')

  // A cancelled error must not block a fresh selection or overwrite it.
  await button('Product').click()
  await holdDecode(page)
  await input.setInputFiles(red)
  await page.waitForFunction(() => !!window.releaseImage)
  await shot(1)
  await button('Delete scene').click()
  await button('Undo').click()
  await button('Product').click()
  assert.ok(await button('Add screenshots').isEnabled())
  await input.setInputFiles(green)
  await ready()
  await release(false)
  assert.equal(await images.count(), 4)
  assert.equal(await images.last().getAttribute('src'), saved[1])
  assert.equal(await page.locator('aside .error').count(), 0)

  // A project replacement invalidates the active batch and its entire queue.
  await holdDecode(page)
  await input.setInputFiles(red)
  await page.waitForFunction(() => !!window.releaseImage)
  await input.setInputFiles(blue)
  await page.locator('.project-label').click()
  await button('Load demo').click()
  await page.locator('dialog .primary').click()
  await release()
  await ready()
  assert.equal(await images.count(), 3)
  await shot(3)
  const layout = page.locator('aside select').first()
  await layout.selectOption('intro')
  await button('Product').click()
  await input.setInputFiles(red)
  await ready()
  await shot(3)
  await layout.selectOption('overview')
  assert.equal(await selected.count(), 1)
  await checkCover(page, folder, 'changed-layout')

  // Focusing a caption locks the shot before the first keystroke. Space
  // and undo still belong to the native text field.
  const caption = page.locator('textarea')
  await shot(1)
  const original = await caption.inputValue()
  await button('Play').click()
  await caption.click()
  assert.ok(await button('Play').isVisible())
  const ruler = page.locator('.ruler')
  const at = await ruler.getAttribute('aria-valuenow')
  await caption.press('End')
  await caption.press('Space')
  assert.equal(await caption.inputValue(), original + ' ')
  await caption.press('ControlOrMeta+z')
  assert.equal(await caption.inputValue(), original)
  assert.equal(await ruler.getAttribute('aria-valuenow'), at)
  await checkCover(page, folder, 'caption-undo')
  await page.close()
  console.log('Image batches, cancelled edits, shot bindings and caption focus passed.')
}
