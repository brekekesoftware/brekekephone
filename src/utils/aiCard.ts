// Business card answer from the on-device model -> phonebook fields (no app imports: tested with plain node)
export const cardKeys = [
  'last',
  'first',
  'company',
  'title',
  'work',
  'mobile',
  'email',
] as const
export type CardFields = { [k in (typeof cardKeys)[number]]: string }
// the model may wrap the JSON in words or a code fence: keep the outer braces only.
//   It gives the name as printed (tried on the Mac with llama.cpp: it mixed up family and
//   given names when asked for them); a Latin name is "Given Family", a CJK one "Family Given"
const cjk = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/
export const splitName = (name: string) => {
  const w = name
    .trim()
    .split(/[\s\u3000]+/)
    .filter(Boolean)
  // a Japanese card printed without a space ('佐藤花子', seen on a vertical card): a 4-character
  //   name is most often 2 + 2; other lengths stay whole in the last name for the person to fix
  if (w.length === 1 && cjk.test(w[0]) && [...w[0]].length === 4) {
    return {
      last: [...w[0]].slice(0, 2).join(''),
      first: [...w[0]].slice(2).join(''),
    }
  }
  if (w.length < 2) {
    return { last: w[0] || '', first: '' }
  }
  return cjk.test(name)
    ? { last: w[0], first: w.slice(1).join(' ') }
    : { last: w[w.length - 1], first: w.slice(0, -1).join(' ') }
}
// "Tel 03-…", "携帯 090-…": the field already says what the number is; keep only the
//   number, with its "(03)" area code, and drop a trailing note like "(代)" (main line)
const numberOnly = (t: string) => t.match(/\+?\(?\d[\d\s\-().]*\d\)?/)?.[0] || t
// the small model reads a postal code (〒530-0001) or a price ('6.50') as a phone, or adds digits
//   on a vertical card: a phone has 7 to 15 digits, and a domestic number (leading 0) 10 or 11
const phoneOnly = (t: string) => {
  const n = numberOnly(t)
  const d = n.replace(/\D/g, '')
  const ok =
    d.length >= 7 &&
    d.length <= 15 &&
    (n.startsWith('+') ||
      !d.startsWith('0') ||
      // a Japanese mobile or IP number (050/070/080/090) always has 11 digits
      (/^0[5789]0/.test(d)
        ? d.length === 11
        : d.length === 10 || d.length === 11))
  return ok ? n : ''
}
export const parseCard = (text: string): CardFields => {
  const j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
  const str = (k: string) => (typeof j[k] === 'string' ? j[k].trim() : '')
  const f: CardFields = {
    ...splitName(str('name')),
    company: str('company'),
    title: str('title'),
    work: phoneOnly(str('work')),
    mobile: phoneOnly(str('mobile')),
    email: str('email'),
  }
  // every business card has a phone or an email; a menu or a sign the model filled in has neither
  //   (judged on the model's words: a misread number on a real card is dropped above, the card stays)
  const digits = (k: string) => str(k).replace(/\D/g, '').length
  if (
    digits('work') < 7 &&
    digits('mobile') < 7 &&
    !str('email').includes('@')
  ) {
    throw new Error('no card in the picture')
  }
  return f
}
