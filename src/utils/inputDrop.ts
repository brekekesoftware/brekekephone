import { Platform } from 'react-native'

// A70: iOS draws the words of a 16/22 input 2 pt above the board's .field value
// (measured beside boards account-signin and contacts-pb-save-failed); a
// transform moves the words and keeps the field's height
export const inputDrop =
  Platform.OS === 'ios' ? { transform: [{ translateY: 5 / 3 }] } : null
