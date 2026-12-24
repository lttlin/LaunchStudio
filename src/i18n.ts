import en from './locales/en.json' with { type: 'json' }
import hans from './locales/zh-Hans.json' with { type: 'json' }
import hant from './locales/zh-Hant.json' with { type: 'json' }
import ja from './locales/ja.json' with { type: 'json' }
import ko from './locales/ko.json' with { type: 'json' }
import es from './locales/es.json' with { type: 'json' }

export const translations = { en, 'zh-Hans': hans, 'zh-Hant': hant, ja, ko, es }
export const names = {
  en: 'English',
  'zh-Hans': '简体中文',
  'zh-Hant': '繁體中文',
  ja: '日本語',
  ko: '한국어',
  es: 'Español',
}
export type Locale = keyof typeof translations
export type Key = keyof typeof en
export type Translate = (key: Key) => string
export const localeKey = 'launchstudio.language'

export function detect(languages: readonly string[], language = '', saved?: string | null): Locale {
  if (saved && Object.hasOwn(translations, saved)) return saved as Locale
  for (const tag of [...languages, language]) {
    try {
      const { language: base, script, region } = new Intl.Locale(tag.replaceAll('_', '-'))
      if (base === 'zh') {
        if (script === 'Hant' || (!script && ['TW', 'HK', 'MO'].includes(region ?? '')))
          return 'zh-Hant'
        return 'zh-Hans'
      }
      if (Object.hasOwn(translations, base)) return base as Locale
    } catch {
      /* Ignore malformed preferences. */
    }
  }
  return 'en'
}

export function translator(
  locale: Locale,
  data: Partial<typeof en> = translations[locale],
): Translate {
  return (key) => data[key] || en[key]
}
