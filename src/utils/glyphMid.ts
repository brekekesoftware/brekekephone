import { isIos } from '#/config'
import type { ThemeTokens } from '#/stores/themeStore'

// A big digit with lineHeight = fontSize (design: line-height 1).
// The web centres the glyph in that short line; iOS puts it at the top, so on
// the iPhone the park slot number and the keypad digits sat ~7 pt high
// (board park-pick, keypad-empty). Move it down by half the cut, like the web.
export const glyphMid = (
  t: ThemeTokens,
  fontSize: number,
  lineHeight: number,
) => {
  const shift =
    isIos && t.fontIosLine ? (t.fontIosLine * fontSize - lineHeight) / 2 : 0
  return shift > 0 ? { transform: [{ translateY: Math.round(shift) }] } : null
}
