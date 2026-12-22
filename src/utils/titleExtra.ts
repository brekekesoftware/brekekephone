// A63: the header reserves room for one 36 dp line of the big title. A 2nd line needs
// one more, and at a large font size Android draws each line taller: without that
// room the header covered the first line under the title. iPhone and web pass scale 1.
export const titleExtra = (lines: number, lineHeight: number, scale: number) =>
  Math.min(lines || 1, 2) * Math.round(lineHeight * Math.max(1, scale)) -
  lineHeight
