// design .endrow .side: the keypad's Hide sits 2.5rem from the screen edge.
// The key row is 288 wide and centred, so Hide's right offset inside the row
// depends on the screen width (390: -11; iPhone 13 mini 375: -3.5).
export const keyRowWidth = 288
export const hideRight = (screenWidth: number) =>
  40 - (screenWidth - keyRowWidth) / 2
