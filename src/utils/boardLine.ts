// A68: the design boards draw body text with line-height 1.4 and no rounding
// (16 px -> 22.4, 14 -> 19.6, 12 -> 16.8); the app wrote 22, 20 and 17, and a
// text with no lineHeight kept RnText's 20 whatever its size (on Android a big
// one lost its descenders, A55). `own` is what the caller set, without RnText's
// base style: no lineHeight, or one within 0.5 of 1.4 x, becomes exactly 1.4 x.
// Any other line (title 30/36, 12/18, 16/24) is meant and stays.
export const boardLine = (
  own: { fontSize?: number; lineHeight?: number } | null | undefined,
  baseFontSize: number,
) => {
  const fontSize = own?.fontSize || baseFontSize
  const lineHeight = Math.round(fontSize * 14) / 10
  const has = own?.lineHeight
  return has && Math.abs(has - lineHeight) > 0.5 + 1e-9 ? null : { lineHeight }
}
