import { action, observable } from 'mobx'
import { Keyboard } from 'react-native'

export type RnPickerOption = {
  options: {
    key: number | string
    label: string
    icon?: string
    // small grey line under the label
    sub?: string
    // small grey word on the right (design .setrow span)
    aside?: string
    // red, apart from the rows above (design: Delete …)
    danger?: boolean
    // keep the red row 12 pt under the others like the rest (board contacts-buddy-group-menu)
    together?: boolean
    // the red row of board contacts-buddy-group-menu: 14, bold
    redSmall?: boolean
  }[]
  // sheet title (the design's sheet head: title + Done/Save)
  title?: string
  help?: string
  // 2-3 choices: a segmented button that applies at once, Done closes
  segmented?: boolean
  cancelLabel?: string
  confirmLabel?: string
  selectedKey?: string
  onSelect: Function
  onDismiss?: Function
  onConfirm?: Function
}

export class RnPickerStore {
  @observable accessor currentRnPicker: RnPickerOption | null = null

  @action open = (picker: RnPickerOption) => {
    // a sheet takes the keyboard's place (design: no keyboard under any sheet)
    Keyboard.dismiss()
    this.currentRnPicker = picker
  }
  // the rows of the open sheet changed under it (ringtone added): it stays open
  @action update = (o: Partial<RnPickerOption>) => {
    if (this.currentRnPicker) {
      this.currentRnPicker = { ...this.currentRnPicker, ...o }
    }
  }
  @action dismiss = () => {
    this.currentRnPicker?.onDismiss?.()
    this.currentRnPicker = null
  }
}

export const RnPicker = new RnPickerStore()
