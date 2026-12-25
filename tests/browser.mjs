import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import { checkCover, covers } from './covers.mjs'
import { editing } from './editing.mjs'
import { sharing } from './sharing.mjs'
import { sceneLoop, touchLoop } from './loop.mjs'

const url = process.env.STUDIO_URL || 'http://localhost:4316'
const folder = 'output/playwright/launchstudio'
mkdirSync(folder, { recursive: true })
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  downloadsPath: folder,
})
const errors = []
const dict = (lang) =>
  JSON.parse(readFileSync(new URL('../src/locales/' + lang + '.json', import.meta.url), 'utf8'))
async function studio(locales, width = 1366, language = locales[0]) {
  const page = await browser.newPage({
    viewport: { width, height: width < 700 ? 844 : 850 },
    acceptDownloads: true,
    hasTouch: width < 700,
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(9000)
  await page.addInitScript(
    ({ locales, language }) => {
      Object.defineProperty(navigator, 'languages', { get: () => locales })
      Object.defineProperty(navigator, 'language', { get: () => language })
    },
    { locales, language },
  )
  await page.goto(url)
  await page.locator('.screen canvas').waitFor()
  return page
}
function checkVideo(path, seconds, width, height) {
  const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8' })
  const json = run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path])
  const { streams, format } = JSON.parse(json)
  assert.equal(streams.length, 1)
  assert.equal(streams[0].codec_type, 'video')
  assert.equal(streams[0].width, width)
  assert.equal(streams[0].height, height)
  assert.ok(Math.abs(+format.duration - seconds) < 0.04, format.duration)
  const md5 = run('ffmpeg', [
    '-v',
    'error',
    '-xerror',
    '-i',
    path,
    '-vf',
    'scale=160:-2',
    '-f',
    'framemd5',
    '-',
  ])
  const frames = md5
    .trim()
    .split('\n')
    .filter((s) => !s.startsWith('#'))
    .map((s) => s.split(',').at(-1))
  assert.equal(frames.length, seconds * 30)
  const unique = new Set(frames).size
  assert.ok(unique > 10)
  console.log(
    path,
    streams[0].codec_name,
    width + 'x' + height,
    format.duration + 's',
    frames.length + ' decoded frames',
    unique + ' unique',
  )
}
async function exportFile(page, seconds, ratio, label) {
  const [width, height] = { '16:9': [1280, 720], '9:16': [720, 1280], '1:1': [1080, 1080] }[ratio]
  await page.locator('.toolbar select').nth(0).selectOption(ratio)
  await page.locator('.toolbar select').nth(1).selectOption(String(seconds))
  await page.locator('.export').click()
  const download = page.locator('dialog a')
  await page.locator('dialog a,dialog .error').waitFor({ timeout: 150000 })
  assert.ok(await download.isVisible(), await page.locator('dialog').innerText())
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()])
  const path = folder + '/' + label + '-' + file.suggestedFilename()
  await file.saveAs(path)
  checkVideo(path, seconds, width, height)
  const ext = file.suggestedFilename().split('.').at(-1)
  await page.locator('dialog .icon').click()
  return ext
}
async function exports() {
  const page = await studio(['en-US'])
  for (const seconds of [7, 15, 30])
    for (const ratio of ['16:9', '9:16', '1:1']) {
      await exportFile(page, seconds, ratio, 'demo-' + ratio.replace(':', 'x'))
    }
  await page.close()
}
async function codecFallback() {
  const page = await studio(['zh-CN'])
  await exportFile(page, 15, '16:9', 'zh')
  // Disable just H.264 support for this isolated page. VP9 still encodes real frames.
  await page.addInitScript(() => {
    const check = VideoEncoder.isConfigSupported.bind(VideoEncoder)
    VideoEncoder.isConfigSupported = (config) =>
      config.codec.startsWith('avc') ? Promise.resolve({ supported: false, config }) : check(config)
  })
  await page.reload()
  assert.equal(await exportFile(page, 7, '16:9', 'fallback'), 'webm')
  await page.addInitScript(() => {
    VideoEncoder.isConfigSupported = async (config) => ({ supported: false, config })
  })
  await page.reload()
  await page.locator('.export').click()
  await page.locator('dialog .error').waitFor()
  assert.ok((await page.locator('dialog .error').innerText()).includes(dict('zh-Hans').unsupported))
  await page.keyboard.press('Escape')
  await page.locator('dialog').waitFor({ state: 'detached' })
  await checkCover(page, folder, 'without-video-encoder')
  await page.close()
  console.log('WebM fallback and localized encoder error passed.')
}

async function languages() {
  const variants = [
    [['fr-FR', 'en-GB'], 'en'],
    [['ru', 'zh-SG', 'ja'], 'zh-Hans'],
    [['zh-HK'], 'zh-Hant'],
    [['ja-JP'], 'ja'],
    [['ko-KR'], 'ko'],
    [['de-DE', 'es-MX'], 'es'],
    [['it', 'de'], 'en'],
    [['zh-MO'], 'zh-Hant'],
    [['zh-CN'], 'zh-Hans'],
    [['zh-Hant-CN'], 'zh-Hant'],
    [['zh-Hans-TW'], 'zh-Hans'],
    [['zh-TW'], 'zh-Hant'],
    [['pt-BR'], 'es', 'es-419'],
  ]
  for (const [list, lang, fallback] of variants) {
    const page = await studio(list, 360, fallback)
    const t = dict(lang)
    assert.equal(await page.locator('html').getAttribute('lang'), lang)
    assert.equal(await page.locator('.language select').inputValue(), 'auto')
    assert.equal(await page.locator('fieldset input').nth(1).inputValue(), t.demoTag)
    assert.equal(await page.locator('.export').getAttribute('aria-label'), t.export)
    assert.equal(await page.locator('.cover-trigger').getAttribute('aria-label'), t.exportCover)
    assert.equal(await page.locator('nav button').nth(1).textContent(), t.scene)
    assert.equal(await page.locator('.toolbar select').first().getAttribute('aria-label'), t.ratio)
    if (variants.slice(0, 6).some((v) => v[0] === list)) {
      for (const width of [320, 390, 820, 1024, 1440]) {
        await page.setViewportSize({ width, height: 844 })
        const overflow = await page.evaluate(() => {
          const nodes = [
            'header',
            'nav',
            '.colors',
            '.toolbar',
            '.transport',
            '.timeline-title',
            '.fields',
          ]
          return nodes
            .filter((s) => {
              const el = document.querySelector(s)
              return el.scrollWidth > el.clientWidth + 1
            })
            .concat(document.documentElement.scrollWidth > innerWidth ? ['page'] : [])
        })
        assert.deepEqual(overflow, [], lang + ' ' + width + ' ' + overflow)
        if (width <= 390) {
          await touchLoop(page, t)
          const visible = await page.locator('.cover-trigger').evaluate((btn) => {
            const box = btn.getBoundingClientRect()
            const history = document.querySelector('.history').getBoundingClientRect()
            const choices = document.querySelector('.toolbar > .row').getBoundingClientRect()
            return (
              choices.right <= history.left && history.right <= box.left && box.right <= innerWidth
            )
          })
          assert.ok(visible, lang + ' PNG action overlaps another control at ' + width)
        }
        if (width === 320) {
          await checkCover(page, folder, 'narrow-' + lang)
          await page.locator('.project-label').click()
          const inside = async (selector) => {
            const box = await page.locator(selector).boundingBox()
            assert.ok(box && box.x >= -1 && box.x + box.width <= width + 1, lang + ' ' + selector)
          }
          await inside('.project .popup')
          await page.getByRole('button', { name: t.openProject, exact: true }).click()
          await inside('dialog .project-file .primary')
          await page.getByRole('button', { name: t.cancel, exact: true }).click()
          await page.locator('.project-label').click()
          await page.getByRole('button', { name: t.saveProject, exact: true }).click()
          await page.locator('dialog a').waitFor()
          await inside('dialog a')
          const usedOnly = page.getByRole('checkbox', { name: t.usedOnly, exact: true })
          assert.equal(await usedOnly.isChecked(), false)
          assert.ok((await page.locator('.file-details').innerText()).includes(t.fullBackup))
          await usedOnly.press('Space')
          await page.locator('dialog a[download="LaunchStudio-share.launchstudio"]').waitFor()
          assert.ok((await page.locator('.file-details').innerText()).includes(t.sharingCopy))
          assert.equal(
            await page.locator('#asset-usage span').first().textContent(),
            t.screenshotUsage
              .replace('{used}', '3')
              .replace('{total}', '3')
              .replace('{excluded}', '0'),
          )
          assert.equal(await page.locator('#asset-usage span').last().textContent(), t.logoIncluded)
          for (const selector of ['dialog .used-only', '#asset-usage', 'dialog a'])
            await inside(selector)
          assert.ok(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
          const [copy] = await Promise.all([
            page.waitForEvent('download'),
            page.locator('dialog a').click(),
          ])
          assert.equal(copy.suggestedFilename(), 'LaunchStudio-share.launchstudio')
          assert.deepEqual(JSON.parse(readFileSync(await copy.path())).project.images, [
            'demo0',
            'demo1',
            'demo2',
          ])
          await page.keyboard.press('Escape')
        }
        if (width === 390 || width === 1440)
          await page.screenshot({ path: folder + '/' + lang + '-' + width + '.png' })
      }
    }
    await page.close()
  }
  console.log('Locale matching and narrow layouts passed:', variants.length, 'language lists')
  const page = await studio(['es-MX'])
  await page.locator('fieldset input').first().fill('Lumen')
  await page.locator('.toolbar select').first().selectOption('1:1')
  await page.locator('.clip').nth(1).click()
  await page.locator('textarea').fill('一緒に始めよう。 오늘부터 시작해요!')
  const at = await page.locator('.ruler').getAttribute('aria-valuenow')
  for (const lang of ['zh-Hans', 'zh-Hant', 'ko', 'ja', 'es', 'en']) {
    await page.locator('.language select').selectOption(lang)
    assert.equal(await page.locator('html').getAttribute('lang'), lang)
    assert.equal(await page.locator('.ruler').getAttribute('aria-valuenow'), at)
    assert.equal(await page.locator('textarea').inputValue(), '一緒に始めよう。 오늘부터 시작해요!')
    assert.equal(await page.locator('.toolbar select').first().inputValue(), '1:1')
    assert.equal(await page.locator('nav button').nth(1).textContent(), dict(lang).scene)
  }
  await page.locator('.saved').waitFor({ state: 'attached' })
  await page.reload()
  await page.locator('.screen canvas').waitFor()
  assert.equal(await page.locator('html').getAttribute('lang'), 'en')
  assert.equal(await page.locator('fieldset input').first().inputValue(), 'Lumen')
  await page.locator('.clip').nth(1).click()
  assert.match(await page.locator('textarea').inputValue(), /오늘/)
  await page.locator('.language select').selectOption('auto')
  assert.equal(await page.locator('html').getAttribute('lang'), 'es')
  assert.equal(await page.evaluate(() => localStorage.getItem('launchstudio.language')), null)
  assert.equal(await page.locator('textarea').inputValue(), '一緒に始めよう。 오늘부터 시작해요!')
  await page.close()
  console.log('Manual language, project and caption survived switching and reload.')
}

async function portableProject(page) {
  const select = async (label) => {
    await page.locator('.project-label').click()
    await page.getByRole('button', { name: label, exact: true }).click()
  }
  const current = page.getByRole('textbox', { name: 'Product name', exact: true })
  await page.getByRole('button', { name: 'Product', exact: true }).click()
  const originalName = await current.inputValue()
  await page
    .getByRole('textbox', { name: 'Import from URL' })
    .fill('https://example.org/unsubmitted')
  await select('Save project file')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('dialog a').click(),
  ])
  assert.equal(download.suggestedFilename(), 'LaunchStudio.launchstudio')
  const buffer = readFileSync(await download.path())
  const file = { name: download.suggestedFilename(), mimeType: 'application/json', buffer }
  const data = JSON.parse(buffer)
  assert.doesNotMatch(buffer.toString(), /unsubmitted|mark\.png|screen\.png/)
  assert.match(data.project.logo, /^data:image\/png/)
  assert.match(data.project.images[0], /^data:image\/(png|webp)/)
  await page.keyboard.press('Escape')
  await select('New project')
  await page.locator('dialog .primary').click()
  await current.fill('Keep this edit')
  const traffic = []
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) traffic.push(req.url())
  })
  await select('Open project')
  const picker = page.locator('dialog input[type=file]')
  const replace = page.locator('dialog .primary')
  for (const src of ['https://example.org/unwanted.png', data.project.logo.slice(0, 66) + 'AAAA']) {
    const broken = { ...data, project: { ...data.project, logo: src } }
    await picker.setInputFiles({ ...file, buffer: Buffer.from(JSON.stringify(broken)) })
    await page.locator('dialog .error').waitFor()
    assert.equal(await replace.isEnabled(), false)
  }
  await picker.setInputFiles(file)
  await page.locator('dialog .file-details').waitFor()
  await page.keyboard.press('Escape')
  assert.equal(await current.inputValue(), 'Keep this edit')
  await select('Open project')
  await picker.setInputFiles(file)
  await replace.click()
  await page.locator('.logo-image img').waitFor()
  await page.locator('.shot img').waitFor()
  assert.equal(await current.inputValue(), originalName)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  assert.equal(await current.inputValue(), 'Keep this edit')
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  assert.equal(await current.inputValue(), originalName)
  assert.deepEqual(traffic, [])
  await page.locator('.saved').waitFor()
  await page.reload()
  await page.locator('.shot img').waitFor()
  await page.locator('.clip').nth(1).click()
  assert.equal(await page.locator('textarea').inputValue(), '我们的计划，清晰可见。')
  await checkCover(page, folder, 'restored')
  console.log('Local project, images, invalid input, cancel, restore, undo and reloading passed.')
}

async function editor() {
  const page = await studio(['en'])
  const button = (name) => page.getByRole('button', { name, exact: true })
  const input = (name) => page.getByRole('textbox', { name, exact: true })
  const name = input('Product name')
  const tagline = input('Tagline')
  const fillUrl = async (href) => {
    await input('Import from URL').fill(href)
    await button('Import name and tagline').click()
    await page.locator('.import small').waitFor()
  }
  const title = async () => page.locator('.project-label span').textContent()
  assert.equal(await button('01 Intro 3s').count(), 1)
  await page.route('https://api.github.com/repos/studio/example', (route) =>
    route.fulfill({
      json: { name: 'Paper', description: 'Make notes.' },
      headers: { 'access-control-allow-origin': '*' },
    }),
  )
  await page.route('https://demo.example/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<head><title>Demo</title><meta content="Canvas &amp; Ink" property="og:site_name"><meta name="description" content="Your thoughts."></head>',
      headers: { 'access-control-allow-origin': '*' },
    }),
  )
  await page.route('https://blocked.example/**', (route) => route.abort())
  await fillUrl('invalid url')
  assert.match(await page.locator('.import small').textContent(), /Enter a public/)
  await fillUrl('https://github.com/studio/example')
  assert.equal(await name.inputValue(), 'Paper')
  assert.equal(await tagline.inputValue(), 'Make notes.')
  await input('Import from URL').fill('https://demo.example/?preview=1#section')
  assert.equal(await page.locator('#url-privacy').textContent(), dict('en').urlPrivacy)
  const request = page.waitForRequest('https://demo.example/**')
  await button('Import name and tagline').click()
  const sent = await request
  assert.equal(sent.url(), 'https://demo.example/')
  assert.equal(sent.headers().referer, undefined)
  assert.equal(await input('Import from URL').inputValue(), 'https://demo.example/')
  await page.locator('.import small.success').waitFor()
  assert.equal(await name.inputValue(), 'Canvas & Ink')
  await fillUrl('https://blocked.example/')
  assert.equal(await name.inputValue(), 'Canvas & Ink')
  assert.match(await page.locator('.import small').textContent(), /Enter the details/)
  await page.locator('.suggest').click()
  assert.equal(await name.inputValue(), 'blocked.example')
  assert.equal(await tagline.inputValue(), 'Your thoughts.')
  await button((await title()) + ' · Project menu').click()
  await button('Rename project').click()
  await page.locator('dialog input').fill('My project')
  await page.locator('dialog .primary').click()
  assert.equal(await title(), 'My project')
  await button('My project · Project menu').click()
  await button('New project').click()
  await page.locator('dialog .primary').click()
  assert.equal(await name.inputValue(), '')
  assert.equal(await tagline.inputValue(), '')
  assert.equal(await title(), 'Untitled project')
  assert.equal(await page.locator('.hint').textContent(), dict('en').empty)
  assert.equal(await page.locator('.cover-trigger').isDisabled(), true)
  await name.fill('Nova')
  await tagline.fill('輕鬆一起工作。自由な発想を。 매일의 기록.')
  await button('#87BFFF').click()
  await button('Undo').click()
  assert.equal(await input('Brand color HEX').inputValue(), '#B49BFF')
  await button('Redo').click()
  assert.equal(await input('Brand color HEX').inputValue(), '#87BFFF')
  const image = async (logo) => {
    const data = await page.evaluate((logo) => {
      const c = document.createElement('canvas')
      c.width = logo ? 190 : 960
      c.height = logo ? 190 : 640
      const ctx = c.getContext('2d')
      ctx.fillStyle = logo ? '#243984' : '#182234'
      ctx.fillRect(0, 0, c.width, c.height)
      ctx.fillStyle = 'white'
      ctx.font = 'bold 90px system-ui'
      ctx.fillText(logo ? 'N' : 'Nova', 55, 128)
      return c.toDataURL()
    }, logo)
    return {
      name: logo ? 'mark.png' : 'screen.png',
      mimeType: 'image/png',
      buffer: Buffer.from(data.split(',')[1], 'base64'),
    }
  }
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles(await image(true))
  await page.locator('.logo-image img').waitFor()
  await page
    .locator('input[type=file]')
    .last()
    .setInputFiles(await image(false))
  await page.locator('.shot img').waitFor()
  await button('Style').click()
  await button('Glow').click()
  await page.locator('.clip').nth(1).click()
  await page.locator('textarea').fill('我们的计划，清晰可见。')
  await page.locator('aside select').last().selectOption('cut')
  await button('Duplicate scene').click()
  assert.equal(await page.locator('.clip').count(), 6)
  await button('Move earlier').click()
  await button('Delete scene').click()
  assert.equal(await page.locator('.clip').count(), 5)
  await page.locator('.joint button').first().click()
  await page.locator('.joint .popup button').nth(2).click()
  assert.match(await page.locator('.joint button').first().getAttribute('aria-label'), /Zoom/)
  const ruler = await page.locator('.ruler').boundingBox()
  await page.mouse.move(ruler.x + 15, ruler.y + 15)
  await page.mouse.down()
  await page.mouse.move(ruler.x + ruler.width * 0.5, ruler.y + 15, { steps: 10 })
  await page.mouse.up()
  const playhead = async () => Number(await page.locator('.ruler').getAttribute('aria-valuenow'))
  assert.ok(Math.abs((await playhead()) - 7.5) < 0.03)
  await button('Play').click()
  await page.waitForFunction(() => Number(document.querySelector('.ruler').ariaValueNow) > 7.9)
  await button('Pause').click()
  assert.ok((await playhead()) > 7.9)
  await button('Expand preview').click()
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.expanded').count(), 0)
  await page.locator('.saved').waitFor()
  await page.reload()
  await page.locator('.logo-image img').waitFor()
  await page.locator('.shot img').waitFor()
  await page.locator('.clip').nth(1).click()
  assert.equal(await page.locator('textarea').inputValue(), '我们的计划，清晰可见。')
  await page.screenshot({ path: folder + '/custom.png' })
  await portableProject(page)
  await button('Export video').click()
  await button('Cancel').click()
  await exportFile(page, 7, '16:9', 'custom')
  await page.close()
  console.log('Metadata fixtures, uploads, editing, scrubbing, saving and custom export passed.')
}
try {
  await sceneLoop(studio, folder, exportFile)
  await sharing(studio, folder, exportFile)
  await editing(studio, folder)
  await covers(studio, folder, dict('en'))
  await codecFallback()
  await languages()
  await editor()
  await exports()
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
