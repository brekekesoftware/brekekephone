// A55 (Samsung, design font Noto Sans JP): a text with a big fontSize but no
// lineHeight of its own kept RnText's 20 pt line, so Android cut its
// descenders (sheet title 'My status': the 'y'; A52 fixed 'Language' alone).
// On Android only: fontSize >= 18 with no own lineHeight gets 1.4 x fontSize
// (20 -> 28, the A52 picker title value). An own lineHeight is kept.
export const androidTextLine = (
  style: { fontSize?: number; lineHeight?: number } | null | undefined,
  android: boolean,
) =>
  !android || !style?.fontSize || style.fontSize < 18 || style.lineHeight
    ? null
    : { lineHeight: Math.ceil(style.fontSize * 1.4) }
