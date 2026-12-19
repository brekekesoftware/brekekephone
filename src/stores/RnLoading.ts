import { action, observable } from 'mobx'

export class RnLoadingStore {
  @observable accessor count = 0
  // board app-lpc-ask-busy: the save comes from Turn on in the fallback-connection sheet;
  //   any other save says 'Saving…' (board app-account-save-busy)
  @observable accessor lpcOn = false

  @action show = () => {
    this.count += 1
  }
  @action hide = () => {
    this.count = Math.max(0, this.count - 1)
    if (this.count === 0) {
      this.lpcOn = false
    }
  }
}

export const RnLoading = new RnLoadingStore()
