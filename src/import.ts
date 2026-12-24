// Strip the query first. Even a scheme in a query value must not affect parsing.
export function withoutParameters(input: string) {
  return input.trim().split(/[?#]/, 1)[0]
}

// Request only the public URL supplied in the editor. Never forward cookies.
export function sourceFor(input: string) {
  const raw = withoutParameters(input)
  const url = new URL(raw.includes('://') ? raw : 'https://' + raw)
  if (
    !/^https?:$/.test(url.protocol) ||
    url.username ||
    url.password ||
    !url.hostname.includes('.')
  )
    throw Error('invalidUrl')
  if (/^(www\.)?github\.com$/.test(url.hostname)) {
    const parts = url.pathname.split('/').filter(Boolean)
    const owner = parts[0],
      repo = parts[1]?.replace(/\.git$/i, '')
    if (!owner || !repo || !/^[\w-]+$/.test(owner) || !/^[\w.-]+$/.test(repo))
      throw Error('invalidUrl')
    return { href: 'https://api.github.com/repos/' + owner + '/' + repo, github: true }
  }
  return { href: url.href, github: false }
}

export function suggestName(input: string) {
  const { href, github } = sourceFor(input)
  const url = new URL(href)
  return (github ? url.pathname.split('/').at(-1)! : url.hostname.replace(/^www\./, '')).slice(
    0,
    48,
  )
}

function extractHtml(html: string) {
  // Only decode plain text. Do not mount, execute or load any page resources.
  const decode = (str: string) => {
    const el = document.createElement('textarea')
    el.innerHTML = str.replaceAll('<', '&lt;')
    return el.value.trim().replace(/\s+/g, ' ')
  }
  const meta = new Map<string, string>()
  for (const [tag] of html.matchAll(/<meta\s[^>]*>/gi)) {
    const attrs = new Map<string, string>()
    for (const [, key, , value] of tag.matchAll(/([\w-]+)\s*=\s*(["'])(.*?)\2/gs)) {
      attrs.set(key.toLowerCase(), value)
    }
    const key = attrs.get('name') || attrs.get('property')
    if (key) meta.set(key.toLowerCase(), attrs.get('content') || '')
  }
  return {
    name: decode(
      meta.get('og:site_name') ||
        meta.get('og:title') ||
        html.match(/<title[^>]*>(.*?)<\/title>/is)?.[1] ||
        '',
    ),
    tagline: decode(meta.get('description') || meta.get('og:description') || ''),
  }
}

export async function importProduct(input: string, signal: AbortSignal) {
  let src
  try {
    src = sourceFor(input)
  } catch {
    throw Error('invalidUrl')
  }
  const res = await fetch(src.href, {
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([signal, AbortSignal.timeout(9000)]),
  })
  if (!res.ok || !res.body) throw Error('importError')
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let body = ''
  try {
    while (body.length < 512000) {
      const chunk = await reader.read()
      if (chunk.done) break
      body += chunk.value
      if (!src.github && /<\/head>/i.test(body)) break
    }
  } finally {
    void reader.cancel()
  }
  const info = src.github ? JSON.parse(body) : extractHtml(body)
  const name = typeof info.name === 'string' ? info.name.trim().slice(0, 48) : ''
  if (!name) throw Error('importError')
  const tagline = src.github ? info.description : info.tagline
  return { name, tagline: typeof tagline === 'string' ? tagline.trim().slice(0, 120) : '' }
}
