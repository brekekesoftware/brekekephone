// The numbers of the large-font layout (A73), with no React Native in them so
// that unit tests can read them. The phone's font size is a layout state, not
// only bigger letters.

// line limits lift and boxes grow from the first step over the normal size
export const largeFrom = 1.05
// from here a narrow row puts its parts under each other (our choice per
// layout, no platform standard)
export const stackFrom = 1.3

// Android reports 1.3 as 1.2999999523: every "from 1.3" rule was off there
export const roundScale = (scale: number) => Math.round(scale * 100) / 100

// Limits, only for letters that are big already or sit in a fixed grid. No
// label limit under 1.3.
export const maxScale = {
  // five labels in one fixed row at the bottom of the screen
  tabBar: 1.3,
  // the big page title is 30 pt already
  title: 1.6,
  // keypad digit and its letters sit in a 3 x 4 grid of circles
  keypad: 1.3,
  // call buttons sit in a grid over the End button
  callButton: 1.6,
  // a person's initials sit in a fixed circle
  avatar: 1.3,
  // the typed number: 30 pt digits are large already, and its empty field at the
  // full size was 156 pt high, which pushed the keys off the screen
  number: 1.6,
}

// the typed number is one word: it gets smaller until it fits its line (56 each
// side for the delete button), and stops growing at maxScale.number
export const numberCap = (width: number, length: number, digit: number) =>
  Math.min(
    maxScale.number,
    Math.max(1, (width - 112) / (Math.max(1, length) * digit)),
  )

export const fontLevel = (scale: number) =>
  scale >= stackFrom ? 2 : scale > largeFrom ? 1 : 0

// a line that ends inside a word: the next one goes on with the same word
const wordChar = /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}]/u
// jaPhraseWrap joins the letters of a phrase with U+2060; the phone may leave
// it on either side of the break (the iPhone keeps it at the end of the line)
const joiner = '\u2060'
const breakPlace = /[\s\u200b]/
export const brokenWord = (
  lines: { text: string; width: number }[],
): number => {
  // the whole word's width, 0 when no word is split over two lines
  for (let i = 0; i < lines.length - 1; i++) {
    const a = lines[i].text
    const b = lines[i + 1].text
    const end = a.slice(-1)
    const start = b.charAt(0)
    // Japanese may break between phrases, which jaPhraseWrap marks with a
    // ZERO WIDTH SPACE; inside a phrase the letters are joined
    const split =
      (wordChar.test(end) && wordChar.test(start)) ||
      // Reconnecting… is one word: its dots never start a line
      start === '…' ||
      (!breakPlace.test(end) &&
        !breakPlace.test(start) &&
        (a.slice(-2).includes(joiner) || start === joiner))
    if (!split) {
      continue
    }
    // no line breaks at a hyphen before a digit: 03-3459-2210 is one word
    let gap = /[\s\u200b]|-(?!\d)/
    // nor at a hyphen of an address: Android keeps pbx.brekeke-sol.co.jp:8443
    // in one piece and breaks it inside the port
    const address = /\w[.:@]\w/.test(
      (a.split(/[\s\u200b]/).pop() || '') + b.split(/[\s\u200b]/)[0],
    )
    if (address) {
      gap = /[\s\u200b]/
    }
    const tail = a.split(gap).pop() || ''
    const head = b.split(gap)[0] || ''
    return (
      (lines[i].width * tail.length) / Math.max(1, a.length) +
      (lines[i + 1].width * head.length) / Math.max(1, b.length)
    )
  }
  return 0
}

// the multiplier that lets the split word fit its line: never under 1
export const fitScale = (
  now: number,
  lineWidth: number,
  wordWidth: number,
): number => Math.max(1, Math.floor(now * (lineWidth / wordWidth) * 95) / 100)

// parts of a segment control per row: all in one row while their words fit,
// else two (also when the widest word must get up to a fifth smaller), else one
const tabShrink = 0.8
export const tabColumns = (total: number, natural: number[]) => {
  const n = natural.length
  const widest = Math.max(0, ...natural)
  if (widest + 8 <= total / n) {
    return n
  }
  return n > 2 && widest * tabShrink + 8 <= total / 2 ? 2 : 1
}

// the font multiplier that makes the widest word fit its part, never under 1.3;
// undefined when the words fit at the phone's own size
export const tabCap = (
  total: number,
  natural: number[],
  columns: number,
  scale: number,
) => {
  const widest = Math.max(0, ...natural)
  const room = columns > 0 ? total / columns - 8 : 0
  return room > 0 && widest > room && columns > 1
    ? Math.max(1.3, Math.floor(((scale * room) / widest) * 97) / 100)
    : undefined
}

// large font: a button or row of a fixed height grows with its words instead of
// cutting them. A square one (an icon, a keypad key) keeps its shape.
export const growStyle = <T extends { height?: unknown; width?: unknown }>(
  style: T,
) =>
  typeof style.height !== 'number' || style.height === style.width
    ? style
    : {
        ...style,
        height: 'auto' as const,
        minHeight: style.height,
        paddingVertical:
          (style as { paddingVertical?: number }).paddingVertical ?? 4,
      }

// Android (RN 0.87 TextAttributeProps) scales a line height by the phone's full
// font size even when the letters are capped, which draws capped letters low in
// too tall a line: give it the line height that comes out as the capped one
export const cappedLine = (lineHeight: number, cap: number, scale: number) =>
  cap > 0 && scale > cap ? (lineHeight * cap) / scale : lineHeight

// a hint in a field wraps between its words; a word wider than the field would
// be broken in the middle, so the field's text gets the multiplier that lets
// the longest one fit (never under 1). Widths in em, on the wide side.
export const hintCap = (hint: string, width: number, fontSize: number) => {
  const em = Math.max(
    0,
    ...hint
      .split(/[\s\u200b]+/)
      .map(w =>
        [...w.replace(/\u2060/g, '')].reduce(
          (n, c) => n + (c > '\u2e7f' ? 1 : 0.6),
          0,
        ),
      ),
  )
  return em && width > 0 ? Math.max(1, (width * 0.97) / (em * fontSize)) : 0
}

// Android measures the "…" of a cut text with another font than it draws, half
// an em too narrow: at a large font a 3-line preview's dots ran out of their box
// to the edge of the screen. The room to keep free at the end of its lines, in pt.
export const dotsRoom = (fontSize: number, scale: number) =>
  Math.ceil(fontSize * scale * 0.5)
