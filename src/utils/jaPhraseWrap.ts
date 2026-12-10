// Japanese line breaks between phrases, like CSS word-break: auto-phrase
// The design boards use auto-phrase, React Native has no such option
// Phrases come from BudouX (Apache-2.0, github.com/google/budoux, model ja v0.10.5)
// Inside a phrase the chars are joined with WORD JOINER so the line never breaks there
// Between phrases a ZERO WIDTH SPACE allows the break

import model from '#/assets/budoux-ja.json'

type Group = Record<string, number | undefined>
const m = model as Record<string, Group>
const total = Object.values(m).reduce(
  (s, g) => Object.values(g).reduce<number>((a, b) => a + (b || 0), s),
  0,
)
const sc = (g: string, k: string) => m[g]?.[k] || 0

const cjk = /[\u3040-\u30ff\u3400-\u9fff\uff66-\uff9f]/
const WJ = '\u2060'
const ZWSP = '\u200b'
// a phrase longer than this can still break inside, so it never overflows
const maxPhrase = 12

export const jaPhrases = (s: string) => {
  const c = Array.from(s)
  const out: string[] = []
  let cur = c[0] || ''
  for (let i = 1; i < c.length; i++) {
    let x = -total
    const [a3, a2, a1, b0, b1, b2] = [
      c[i - 3],
      c[i - 2],
      c[i - 1],
      c[i],
      c[i + 1],
      c[i + 2],
    ]
    if (i > 2) {
      x += 2 * sc('UW1', a3) + 2 * sc('TW1', a3 + a2 + a1)
    }
    if (i > 1) {
      x +=
        2 * sc('UW2', a2) + 2 * sc('BW1', a2 + a1) + 2 * sc('TW2', a2 + a1 + b0)
    }
    x += 2 * sc('UW3', a1) + 2 * sc('UW4', b0) + 2 * sc('BW2', a1 + b0)
    if (i + 1 < c.length) {
      x +=
        2 * sc('UW5', b1) + 2 * sc('BW3', b0 + b1) + 2 * sc('TW3', a1 + b0 + b1)
    }
    if (i + 2 < c.length) {
      x += 2 * sc('UW6', b2) + 2 * sc('TW4', b0 + b1 + b2)
    }
    if (x > 0) {
      out.push(cur)
      cur = ''
    }
    cur += b0
  }
  out.push(cur)
  return out
}

// a long phrase splits into script runs (katakana, kanji, hiragana, latin)
// so 株式会社ブレケケ・ソリューションズ breaks only after a word: 株式会社|ブレケケ・|ソリューションズ
const script = (ch: string) =>
  /[゠-ヿｦ-ﾟ]/.test(ch) && ch !== '・'
    ? 'k'
    : /[㐀-鿿々]/.test(ch)
      ? 'h'
      : /[぀-ゟ]/.test(ch)
        ? 'g'
        : /[\p{L}\p{N}]/u.test(ch)
          ? 'l'
          : 'p'
const runs = (w: string) => {
  const out: string[] = []
  let prev = ''
  for (const ch of Array.from(w)) {
    const s = script(ch)
    // punctuation such as ・ stays at the end of the run before it
    if (out.length && (s === prev || s === 'p')) {
      out[out.length - 1] += ch
    } else {
      out.push(ch)
    }
    // a new run starts after punctuation
    prev = s
  }
  return out
}
const join = (w: string) =>
  Array.from(w).length > maxPhrase ? w : Array.from(w).join(WJ)

const glue = (p: string) =>
  // spaces stay normal break places: no joiner next to them
  p
    .split(/(\s+)/)
    .map(w =>
      /\s/.test(w)
        ? w
        : Array.from(w).length > maxPhrase
          ? runs(w).map(join).join(ZWSP)
          : join(w),
    )
    .join('')

const cache = new Map<string, string>()
export const jaPhraseWrap = (s: string) => {
  if (!cjk.test(s)) {
    return s
  }
  let r = cache.get(s)
  if (r === undefined) {
    r = jaPhrases(s).map(glue).join(ZWSP)
    if (cache.size > 2000) {
      cache.clear()
    }
    cache.set(s, r)
  }
  return r
}

// design body text-wrap: pretty: a wrapped text never ends with one word alone on its
// last line; the last two words stay together (a no-break space), from three words up
export const noOrphan = (s: string) => {
  if (cjk.test(s)) {
    return jaPhraseWrap(s)
  }
  const w = /^(.*\S\s+\S+) (\S+)$/s.exec(s)
  return w ? `${w[1]}\u00a0${w[2]}` : s
}
