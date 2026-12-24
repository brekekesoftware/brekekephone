// A55 (Samsung, design font Noto Sans JP): an empty Android field with its own
// lineHeight drew the placeholder taller than the field, so its top was cut
// (boards contacts-pb-edit 'Company', 'Mobile', 'Home'; New group chat
// 'Group name'). Android draws the hint with the font's own line, not with
// lineHeight: while the field is empty, drop lineHeight, keep the field's
// height (minHeight) and centre the hint without font padding.
// Typed text keeps the lineHeight it had (it drew right).
// RnTextInput passes empty only for a field with a placeholder: the keypad
// number (no hint) kept the centred line's scroll after the first digit and
// the top of the typed number was cut (board keypad-typed, A55 round 2).
export const placeholderLine = (
  style: { lineHeight?: number } | null | undefined,
  empty: boolean,
  android: boolean,
) =>
  !android || !empty || !style?.lineHeight
    ? null
    : {
        lineHeight: undefined,
        minHeight: style.lineHeight,
        includeFontPadding: false,
        textAlignVertical: 'center' as const,
      }

// A55 round 2 (Samsung, phonebook entry 'Company'): switching the centred line
// off at the first typed letter left the field's old scroll and size: the typed
// 'Ac' sat in a 45 pt box and a typed Job title was not drawn at all. A
// one-line field with a hint keeps the centred line for its whole life, typed
// or not, like a password field (it drew right); a multi-line field keeps it
// only while empty, so typed lines keep their lineHeight.
export const centredLine = (p: {
  placeholder?: string
  value?: string
  defaultValue?: string
  multiline?: boolean
  secureTextEntry?: boolean
}) =>
  !!p.secureTextEntry ||
  (!!p.placeholder && (!p.multiline || (!p.value && !p.defaultValue)))

// A68: the paragraph style of an iPhone field (textAlign, see RnTextInput) cut a
// long hint through a letter with the phone's large font (Transfer to: 'Search
// name or extensic'). A one-line field with a hint ends it in dots, as iOS does
// by itself; a multi-line field must keep wrapping.
export const hintBreak = (
  p: { placeholder?: string; multiline?: boolean },
  ios: boolean,
) =>
  ios && !!p.placeholder && !p.multiline
    ? { lineBreakModeIOS: 'tail' as const }
    : null

// A63: a one-line field with a fixed height (chat compose: 40, padding 6) left
// Noto Sans JP too little room at a large font size: Android scrolled the typed
// line up and cut its top. Such a field gives the line its whole height.
export const fixedHeightLine = (
  style: { height?: unknown } | null | undefined,
  multiline: boolean | undefined,
  android: boolean,
) =>
  !android || multiline || typeof style?.height !== 'number'
    ? null
    : {
        paddingVertical: 0,
        includeFontPadding: false,
        textAlignVertical: 'center' as const,
      }
