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
