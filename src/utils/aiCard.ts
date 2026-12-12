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
export const parseCard = (text: string): CardFields => {
  const j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
  const str = (k: string) => (typeof j[k] === 'string' ? j[k].trim() : '')
  const f: CardFields = {
    ...splitName(str('name')),
    company: str('company'),
    title: str('title'),
    work: numberOnly(str('work')),
    mobile: numberOnly(str('mobile')),
    email: str('email'),
  }
  if (!cardKeys.some(k => f[k])) {
    throw new Error('no text on the card')
  }
  return f
}
