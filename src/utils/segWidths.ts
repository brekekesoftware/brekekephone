// Widths of the parts of a segmented control like the design's .seg (flex: 1):
// equal parts; a part whose word (+ count) is wider than its share keeps its
// own width and the others share what is left. Worked out here because Yoga
// starts a flex part from its minWidth, so flexBasis 0 + minWidth gave parts
// sized by their words on iOS.
// total: inner width of the control; natural: each part's own width.
// Returns undefined until every width is known.
export const segWidths = (
  total: number,
  natural: (number | undefined)[],
): number[] | undefined => {
  if (!(total > 0) || natural.some(n => !(typeof n === 'number' && n > 0))) {
    return undefined
  }
  const nat = natural as number[]
  const fixed = nat.map(() => false)
  let left = total
  let free = nat.length
  // fix every part wider than the share, until none is
  for (;;) {
    const share = left / free
    const i = nat.findIndex((n, j) => !fixed[j] && n > share)
    if (i < 0 || free === 1) {
      return nat.map((n, j) => (fixed[j] ? n : share))
    }
    fixed[i] = true
    left -= nat[i]
    free -= 1
  }
}

// With a large font the words can be wider than the control: they would run into
// each other. The letters then grow only as far as they fit, 8 between two words
// (never under their normal size). The normal font size is left as it is.
export const segFit = (
  total: number,
  natural: (number | undefined)[],
  fontScale: number,
) => {
  const nat = natural.map(n => n || 0)
  const sum = nat.reduce((a, b) => a + b, 0)
  const room = total - 8 * nat.length
  if (!(fontScale > 1) || !(total > 0) || nat.includes(0) || sum <= room) {
    return { widths: segWidths(total, natural), maxScale: undefined }
  }
  const maxScale = Math.max(1, (fontScale * room) / sum)
  const k = maxScale / fontScale
  return {
    widths: segWidths(
      total,
      nat.map(n => n * k + 8),
    ),
    maxScale,
  }
}
