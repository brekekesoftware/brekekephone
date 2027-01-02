import { action, observable } from 'mobx'
import { v4 as newUuid } from 'uuid'

import { ctx } from '#/stores/ctx'
import { intlDebug } from '#/stores/intl'
import type { ErrorRnAlert } from '#/stores/RnAlert'
import { getConnectionStatus } from '#/utils/getConnectionStatus'
import { logShownError } from '#/utils/logShownError'

export type ToastType = 'success' | 'error' | 'warning' | 'info'

interface Toast {
  id: string
  msg: string | undefined
  type: ToastType
  time?: number
  err?: Error
  always?: boolean
}

// board app-toast-stack: at most 3 toasts; a 4th pushes out the oldest
export const maxToasts = 3

export class ToastStore {
  @observable accessor items: Toast[] = []
  private lastInternetToastTime = 0

  @action
  show = (
    msg: string | undefined,
    type: ToastType = 'info',
    time: number = 3000,
    err?: Error,
    always?: boolean,
  ) => {
    // the offline banner already says the network is down: skip other toasts,
    // unless the toast says what an action of the user did not do (always)
    const { message } = getConnectionStatus()
    if (!!message && !always) {
      return
    }
    // board app-toast-stack: the same words show only once
    if (this.items.some(t => t.msg === msg)) {
      return
    }
    const id = newUuid()
    const toast: Toast = { id, msg, type, time, err, always }
    this.items.push(toast)
    if (this.items.length > maxToasts) {
      this.items = this.items.slice(-maxToasts)
    }
    if (time > 0) {
      setTimeout(() => this.hide(id), time)
    }
  }

  @action
  hide = (id: string) => {
    this.items = this.items.filter(t => t.id !== id)
  }

  @action
  // keepAlways: the offline banner clears the stale toasts, but not those that say what an
  // action of the user did not do (A50 (2): Android offline Delete toast vanished at once)
  clearAll = (keepAlways?: boolean) => {
    this.items = keepAlways ? this.items.filter(t => t.always) : []
  }

  @action
  success = (msg: string, time?: number) => {
    this.show(msg, 'success', time)
  }

  @action
  // always: the toast says what an action of the user did not do (e.g. board chat-send-failed),
  //   so it shows also under the offline banner
  error = (a: ErrorRnAlert, time?: number, always?: boolean) => {
    // log error to save it to the debug log
    // convert error message to string if it was constructed using intlDebug
    const err = a.unexpectedErr || a.err
    const en = a.message?.en
    const msg = a.message?.label
    this.show(msg, 'error', time || 5000, err, always)

    if (err) {
      logShownError(...(en ? [en, err] : [err]))
    }
  }

  @action
  warning = (msg: string, time?: number, always?: boolean) => {
    this.show(msg, 'warning', time, undefined, always)
  }

  @action
  info = (msg: string, time?: number, always?: boolean) => {
    this.show(msg, 'info', time, undefined, always)
  }

  internet = (err?: Error) => {
    const now = Date.now()
    const timeSinceLastToast = now - this.lastInternetToastTime
    // Only show if enough time has passed since last internet toast
    if (timeSinceLastToast >= 5000) {
      this.lastInternetToastTime = now
      this.error({ message: intlDebug`Internet connection failed`, err }, 5000)
    }
  }
}

ctx.toast = new ToastStore()
