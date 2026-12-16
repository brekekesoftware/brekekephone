// A boxed text field while it has focus, like the design's `.field.active`
// (page colour with a 1 pt action line inside). The line takes 1 pt, so the
// padding gives it back and the text does not move.
export const fieldFocus = (
  t: { action: string; bg: string },
  padH: number,
  padV: number,
) => ({
  borderWidth: 1,
  borderColor: t.action,
  backgroundColor: t.bg,
  paddingHorizontal: padH - 1,
  paddingVertical: padV - 1,
})
