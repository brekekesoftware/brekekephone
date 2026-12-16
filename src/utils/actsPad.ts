// Bottom of a page's main button bar like the design's `.main > .acts`
// (padding 0.75rem 1rem 2rem): the button ends 32 pt above the screen edge.
// The app root already pads the home bar inset (RootView InsetView), so the
// bar adds only what the inset leaves of those 32 pt (iPhone with a home bar: 0).
export const actsTop = 12
export const actsBtn = 48
// With the keyboard up the bar rides on the keyboard, where no inset pads it:
// keep 12 pt (0.75rem) between the button and the keyboard.
export const actsPadBottom = (inset: number, keyboard = false) =>
  keyboard ? actsTop : Math.max(0, 32 - inset)
export const actsHeight = (inset: number) =>
  actsTop + actsBtn + actsPadBottom(inset)
