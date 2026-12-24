import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detect, translations, translator, type Locale } from '../src/i18n.ts'
import {
  captionOf,
  frameAt,
  newProject,
  timeline,
  retime,
  lengths,
  sizes,
  type Project,
} from '../src/project.ts'
import { wrap, ellipsis } from '../src/render/text.ts'
import { sourceFor } from '../src/import.ts'

test('all six dictionaries are complete and free of blank entries', () => {
  assert.equal(Object.keys(translations).length, 6)
  const reference = Object.keys(translations.en).sort()
  for (const [locale, dict] of Object.entries(translations)) {
    assert.deepEqual(Object.keys(dict).sort(), reference, locale)
    for (const [key, text] of Object.entries(dict)) assert.ok(text.trim(), locale + ' ' + key)
  }
  assert.equal(translator('ko', {})('tag'), translations.en.tag)
  assert.equal(translator('es', { tag: '' })('tag'), translations.en.tag)
})

test('locale order, region, script, fallback, invalid or saved preferences', () => {
  const cases: Record<string, Locale> = {
    zh: 'zh-Hans',
    'zh-Hans': 'zh-Hans',
    'zh-CN': 'zh-Hans',
    zh_sg: 'zh-Hans',
    'zh-Hant': 'zh-Hant',
    'zh-HK': 'zh-Hant',
    'zh-TW': 'zh-Hant',
    'zh-MO': 'zh-Hant',
    'zh-Hant-CN': 'zh-Hant',
    'zh-Hans-HK': 'zh-Hans',
    'ja-JP': 'ja',
    'KO-kr': 'ko',
    'es-419': 'es',
    'es-MX': 'es',
    'en-GB': 'en',
    fr: 'en',
  }
  for (const [tag, locale] of Object.entries(cases))
    assert.equal(detect(['--', 'de', tag]), locale, tag)
  assert.equal(detect(['ru', 'es-AR', 'zh-TW'], 'ko'), 'es')
  assert.equal(detect(['de'], 'ja-JP'), 'ja')
  assert.equal(detect(['ja'], 'de', 'zh-Hant'), 'zh-Hant')
  assert.equal(detect(['ko'], 'de', '__proto__'), 'ko')
  assert.equal(detect([]), 'en')
})

test('demo text follows locale until a user changes a field', () => {
  const p = newProject()
  assert.notEqual(
    captionOf(p, p.scenes[0], translator('ko')),
    captionOf(p, p.scenes[0], translator('en')),
  )
  p.tagline = 'Hello!'
  assert.equal(captionOf(p, p.scenes[0], translator('ja')), 'Hello!')
  p.scenes[0].caption = ''
  assert.equal(captionOf(p, p.scenes[0], translator('ja')), '')
})

test('timeline covers every frame, preserves length and supports hard cuts', () => {
  for (const duration of lengths)
    for (const ratio of Object.keys(sizes)) {
      const p: Project = { ...newProject(), duration, ratio: ratio as Project['ratio'] }
      p.scenes = retime(p, 2, duration / 2)
      const items = timeline(p)
      assert.equal(items.at(-1)?.end, duration)
      assert.ok(Math.abs(items[2].length - duration / 2) < 1e-6)
      assert.equal(frameAt(p, -1).progress, 0)
      assert.equal(frameAt(p, duration + 1).progress, 1)
      items.forEach(({ start, end }, i) => {
        assert.equal(frameAt(p, start).index, i)
        assert.equal(frameAt(p, end - 0.0001).index, i)
        if (i < items.length - 1) assert.ok(frameAt(p, end - 0.0001).mix > 0.99)
        p.scenes[i].transition = 'cut'
        assert.equal(frameAt(p, end - 0.0001).mix, 0)
      })
    }
})

test('CJK, dense Latin strings, grapheme clusters, punctuation, newlines', () => {
  const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' })
  const measure = (s: string) => [...segmenter.segment(s)].length
  for (const str of [
    '项目进度一目了然。',
    'ひとつの場所で。',
    '한국어자막입니다',
    '123456789',
    '🙂🧑🏽‍💻🙂🧑🏽‍💻🙂',
  ]) {
    const lines = wrap(str, 4, measure)
    assert.equal(lines.join(''), str)
    for (const line of lines) {
      assert.ok(measure(line) <= 4)
      assert.ok(!line.startsWith('。'))
    }
  }
  assert.deepEqual(wrap('One two\n三', 4, measure), ['One', 'two', '三'])
  assert.equal(ellipsis('one two three', 4, measure), 'one…')
})
test('metadata URLs use public repository API or simple page fetch', () => {
  assert.deepEqual(sourceFor('github.com/a-b/tool.git?ref=main'), {
    href: 'https://api.github.com/repos/a-b/tool',
    github: true,
  })
  assert.equal(sourceFor('https://example.com/demo#section').href, 'https://example.com/demo')
  const restricted = new URL('https://example.com/')
  restricted.username = 'example'
  assert.throws(() => sourceFor(restricted.href))
  restricted.username = ''
  restricted.password = 'example'
  for (const input of [
    '',
    'github.com/org',
    'not a link',
    'file:///bad',
    restricted.href,
    'javascript:alert(1)',
  ])
    assert.throws(() => sourceFor(input))
})

test('URL import drops the query and fragment while preserving escaped path characters', () => {
  for (const input of [
    'https://example.org/public%3Fdemo?preview=1#title',
    'example.org/public%3Fdemo?next=https://example.com/detail',
    'https://example.org/public%3Fdemo#section?ref=1',
  ])
    assert.equal(sourceFor(input).href, 'https://example.org/public%3Fdemo')
  assert.throws(() => sourceFor('?next=https://example.org'))
})

test('minimum shot length survives reducing a 30 second sequence to 7 seconds', () => {
  const p = newProject()
  p.duration = 30
  p.scenes = retime(p, 2, 27)
  p.duration = 7
  p.scenes = retime(p)
  const clips = timeline(p)
  assert.ok(clips.every((clip) => clip.length >= 0.5 - 1e-8))
  assert.equal(clips.at(-1)?.end, 7)
})

test('punctuation stays with the whole word if it fits on the next line', () => {
  assert.deepEqual(
    wrap('what’s next.', 11, (s) => s.length),
    ['what’s', 'next.'],
  )
})
