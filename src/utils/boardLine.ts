// A68: the design boards draw body text with line-height 1.4 and no rounding
// (16 px -> 22.4, 14 -> 19.6, 12 -> 16.8); the app wrote 22, 20 and 17, and a
// text with no lineHeight kept RnText's 20 whatever its size (on Android a big
// one lost its descenders, A55). `own` is what the caller set, without RnText's
// base style: no lineHeight, or one within 0.5 of 1.4 x, becomes exactly 1.4 x.
// Any other line (title 30/36, 12/18, 16/24) is meant and stays.
// An animated size (HeaderTitle's shrinking title) is not a number: left alone,
// a NaN line height made every page header about 50 pt too tall on Android.
export const boardLine = (
  own: { fontSize?: unknown; lineHeight?: unknown } | null | undefined,
  baseFontSize: number,
  // the phone's px per point: React Native rounds a line UP to whole pixels, the
  // boards' browser to the nearest one (16.8 pt at 1.875x: 32 px against 31;
  // 22.4 pt at 3x: 68 px against 67, a third of a point more on every row)
  pxPerDp?: number,
) => {
  if (
    [own?.fontSize, own?.lineHeight].some(
      v => v !== undefined && typeof v !== 'number',
    )
  ) {
    return null
  }
  const fontSize = (own?.fontSize as number) || baseFontSize
  const lineHeight = Math.round(fontSize * 14) / 10
  const has = own?.lineHeight as number | undefined
  return has && Math.abs(has - lineHeight) > 0.5 + 1e-9
    ? null
    : {
        lineHeight: pxPerDp
          ? (Math.round(lineHeight * pxPerDp - 0.01) - 0.01) / pxPerDp
          : lineHeight,
      }
}

// A68: where the boards' browser puts a text's baseline, against where iOS does.
// The browser rounds the font's ascent and descent to whole points and the half
// leading down; iOS keeps the fractions. The boards' font (Noto Sans JP, ascent
// 1.16, descent 0.288) at 14 px sits 0.9 pt higher on a board than on the
// iPhone, at 16 px 0.2: a row's second line looked 1 pt low under its title.
export const iosBoardShift = (fontSize: unknown, lineHeight: unknown) => {
  if (typeof fontSize !== 'number' || typeof lineHeight !== 'number') {
    return 0
  }
  const ascent = fontSize * 1.16
  const descent = fontSize * 0.288
  const whole = Math.round(ascent) + Math.round(descent)
  const board = Math.floor((lineHeight - whole) / 2) + Math.round(ascent)
  const ios = (lineHeight - ascent - descent) / 2 + ascent
  return Math.round((board - ios) * 100) / 100
}
