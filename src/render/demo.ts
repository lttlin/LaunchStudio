import { box, orbit, surface } from './art.ts'
import type { Key, Locale, Translate } from '../i18n.ts'

export function demoScreen(number: number, t: Translate, locale: Locale) {
  const dark = number === 1
  const c = surface(1200, 760)
  c.canvas.lang = locale
  const ink = dark ? '#f4f2ff' : '#19192b',
    muted = dark ? '#a09ead' : '#717182',
    paper = dark ? '#18171e' : 'white'
  const line = dark ? '#363443' : '#ecebf3'
  const purple = dark ? '#b99ffb' : '#7655ee'
  function label(
    str: string,
    x: number,
    y: number,
    size = 20,
    color = ink,
    weight = 550,
    width = 860,
  ) {
    c.fillStyle = color
    c.font = weight + ' ' + size + 'px system-ui, sans-serif'
    c.fillText(str, x, y, width)
  }
  box(c, 0, 0, 1200, 760, 0, paper)
  box(c, 0, 0, 233, 760, 0, dark ? '#211f2a' : '#f7f7fb')
  orbit(c, 42, 45, 32, ink)
  label('Orbit', 67, 54, 28, ink, 750)
  const menu: Key[] = [
    'workspace',
    'tasks',
    'inbox',
    'progress',
    'projects',
    'design',
    'release',
    'roadmap',
  ]
  menu.forEach((key, i) => {
    const y = 129 + i * 55 + (i > 3 ? 52 : 0)
    if (i === [0, 1, 3][number]) box(c, 14, y - 30, 205, 46, 10, dark ? '#39324f' : '#ebe6ff')
    if (i === 4) {
      label(t(key), 27, y, 16, muted)
      return
    }
    box(
      c,
      30,
      y - 15,
      17,
      17,
      i < 4 ? 5 : 9,
      [purple, '#6db7ed', '#ff926d', '#ec7edb', '', purple, '#ffb962', '#6abda6'][i],
    )
    if (i < 4) box(c, 34, y - 11, 9, 9, 2, paper)
    label(t(key), 61, y, 19, i === [0, 1, 3][number] ? purple : muted, 550, 150)
  })
  label(t('team') + '    /    ' + t(menu[[0, 1, 3][number]]), 270, 53, 18, muted)
  for (let i = 0; i < 4; i++) {
    box(c, 1030 + i * 29, 24, 42, 42, 21, paper)
    box(c, 1033 + i * 29, 27, 36, 36, 18, ['#ffb87b', '#afa1fb', '#85d7bf', '#f9a7bf'][i])
    label('ANLK'[i], 1045 + i * 29, 51, 15, '#27223c')
  }
  box(c, 233, 85, 970, 2, 0, line)
  label(t(menu[[0, 1, 3][number]]), 273, 160, 38, ink, 700)
  box(c, 1004, 118, 153, 46, 11, purple)
  label('+   ' + t('new'), 1019, 148, 18, paper, 640, 120)
  const items: Key[] = ['website', 'design', 'research', 'release', 'brand', 'roadmap']
  if (number === 0) {
    for (let i = 0; i < 3; i++) {
      const x = 273 + i * 302
      const g = c.createLinearGradient(x, 205, x + 262, 330)
      g.addColorStop(0, ['#b5acfa', '#ffcdaa', '#9edbd5'][i])
      g.addColorStop(1, ['#8063f4', '#ff966e', '#529daf'][i])
      c.save()
      c.beginPath()
      c.roundRect(x, 205, 278, 155, 16)
      c.clip()
      c.fillStyle = g
      c.fillRect(x, 205, 278, 155)
      for (let n = 0; n < 13; n++) {
        c.strokeStyle = '#ffffff60'
        c.lineWidth = 3
        c.beginPath()
        c.ellipse(x + 247, 246, 96, 34 + n * 7, i + n * 0.02 - 0.62, 0, Math.PI * 2)
        c.stroke()
      }
      label('0' + (i + 1), x + 18, 241, 17, '#272349')
      label(t(items[i]), x + 18, 335, 24, '#211e39', 640, 247)
      c.restore()
    }
    label(t('today'), 273, 428, 28)
  }
  if (number === 2) {
    box(c, 273, 203, 884, 356, 20, '#f7f6ff')
    label('78%', 307, 282, 55, ink, 720)
    label(t('completed'), 310, 320, 21, muted)
    for (let i = 0; i < 20; i++) {
      const v = 58 + 10 * i + Math.sin(i * 1.43) * 37
      box(c, 306 + i * 41, 520 - v, 28, v, 7, i % 5 === 2 ? '#4426b8' : '#aa96ff')
    }
  }
  items.slice(0, [4, 6, 2][number]).forEach((key, i) => {
    const y = [482, 244, 620][number] + i * (number === 1 ? 84 : 70)
    box(c, 274, y - 31, 877, 2, 0, line)
    box(c, 282, y, 22, 22, 6, i === 0 ? purple : muted)
    if (i !== 0) box(c, 284, y + 2, 18, 18, 5, paper)
    else label('✓', 284, y + 18, 18, paper)
    label(t(key), 325, y + 20, 23, ink, 560, 302)
    box(c, 713, y + 5, 158, 10, 5, line)
    box(c, 713, y + 5, 150 - i * 22, 10, 5, purple)
    label(t(i === 0 ? 'completed' : 'today'), 921, y + 18, 18, muted, 500, 147)
    box(c, 1102, y - 5, 32, 32, 16, ['#ffb87b', '#afa1fb', '#85d7bf'][i % 3])
  })
  return c.canvas
}
