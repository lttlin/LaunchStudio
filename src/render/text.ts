const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' })
const words = new Intl.Segmenter('en', { granularity: 'word' })
const split = (s: string) => Array.from(graphemes.segment(s), (part) => part.segment)
const closing = /^[。，、！？：；」』）】…,.!?;:)]/u
export function wrap(text: string, max: number, measure: (s: string) => number) {
  const lines: string[] = []
  for (const paragraph of text.split(/\r?\n/)) {
    let line = ''
    const tokens: string[] = []
    for (const { segment } of words.segment(paragraph)) {
      if (tokens.length && (closing.test(segment) || /[（「『【(]$/u.test(tokens.at(-1)!)))
        tokens[tokens.length - 1] += segment
      else tokens.push(segment)
    }
    for (const word of tokens) {
      for (const token of measure(word) > max ? split(word) : [word]) {
        if (line && measure(line + token) > max) {
          if (closing.test(token) || /[（「『【(]$/u.test(line)) {
            const parts = split(line.trimEnd())
            if (parts.length > 1) {
              const tail = parts.pop()!
              lines.push(parts.join(''))
              line = tail + token
              continue
            }
          }
          lines.push(line.trimEnd())
          line = ''
        }
        line += line ? token : token.trimStart()
      }
    }
    lines.push(line.trimEnd())
  }
  return lines
}
export function ellipsis(text: string, width: number, measure: (s: string) => number) {
  const chars = split(text)
  while (chars.length && measure(chars.join('') + '…') > width) chars.pop()
  return chars.join('') + '…'
}
