import { observable, runInAction } from 'mobx'
import { Dimensions } from 'react-native'

import { isWeb } from '#/config'
import { largeFrom, stackFrom } from '#/utils/largeFontRules'

// web has no font scale: it keeps the normal layout
const read = (w: { fontScale: number }) => (isWeb ? 1 : w.fontScale || 1)

// the phone's font size, followed while the app runs
export const fontState = observable({
  scale: read(Dimensions.get('window')),
})
Dimensions.addEventListener('change', ({ window }) =>
  runInAction(() => {
    fontState.scale = read(window)
  }),
)

export const isLarge = () => fontState.scale > largeFrom
export const isStacked = () => fontState.scale >= stackFrom

// the one shared hook (the caller is an observer component)
export const useLargeFont = () => ({
  scale: fontState.scale,
  large: isLarge(),
  stacked: isStacked(),
})

// the same inside a themed style sheet (built again for each font level): the
// normal height, or the smallest one with room above and below the text
export const boxHeight = (height: number, paddingVertical = 6) =>
  isLarge() ? { minHeight: height, paddingVertical } : { height }

// a box with a fixed height takes it as its smallest one and grows with its
// text; null at the normal size, so nothing there moves
export const tall = (height: number, paddingVertical = 6) =>
  isLarge()
    ? { height: 'auto' as const, minHeight: height, paddingVertical }
    : null
