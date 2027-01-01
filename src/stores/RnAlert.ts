import { action, observable } from 'mobx'
import type { ReactElement } from 'react'
import { AppState } from 'react-native'

import type { IntlDebug } from '#/stores/intl'
import { logShownError } from '#/utils/logShownError'

type CommonRnAlertFields = {
  confirmText?: string | boolean
  dismissText?: string | boolean
  dismissOnBackdropPress?: boolean
}

export type PromptRnAlert = CommonRnAlertFields & {
  title: string
  message: string | ReactElement
  onConfirm?: Function
  onDismiss?: Function
  danger?: boolean
  // words that wrap as the text runs, not in even lines (boards account-more .sheet > span)
  greedy?: boolean
}
export type ErrorRnAlert = CommonRnAlertFields & {
  // the sheet title: what failed
  message?: IntlDebug
  // optional line under it: what it means for the user (already translated)
  note?: string
  err?: Error
  unexpectedErr?: Error
}
export type ErrorRnAlert2 = Omit<ErrorRnAlert, 'message'> & {
  message?: string
}

export type TRnAlert =
  | {
      prompt: PromptRnAlert
    }
  | {
      error: ErrorRnAlert2
    }

// console.error also gives plain words here, not only an Error
const errText = (err: unknown) =>
  String((err as Error | undefined)?.message || err)

export class RnAlertStore {
  // need to put `alerts` out of the observable
  //  because ReactElement can not stay in the mobx state
  @observable accessor alertsCount = 0
  alerts: TRnAlert[] = []

  @action prompt = (prompt: PromptRnAlert) => {
    console.log(
      `RnAlert debug: prompt before=${this.alerts.length} count=${this.alertsCount} kinds=${this.alerts.map(a => ('prompt' in a ? 'prompt' : 'error')).join(',')}`,
    )
    this.alerts.push({ prompt })
    this.alertsCount = this.alerts.length
  }
  @action error = (a: ErrorRnAlert) => {
    // log error to save it to the debug log
    // convert error message to string if it was constructed using intlDebug
    const err = a.unexpectedErr || a.err
    const en = a.message?.en
    if (err) {
      logShownError(...(en ? [en, err] : [err]))
    }
    // the same unexpected error again (a sign-in that is tried again): one sheet is enough
    if (a.unexpectedErr && this.isWaiting(a.unexpectedErr)) {
      return
    }
    if (AppState.currentState === 'active') {
      this.alerts.push({
        error: {
          ...a,
          message: a.message?.label,
        },
      })
      this.alertsCount = this.alerts.length
    }
  }
  private isWaiting = (err: unknown) =>
    this.alerts.some(
      w =>
        'error' in w &&
        !!w.error.unexpectedErr &&
        errText(w.error.unexpectedErr) === errText(err),
    )
  // an error that must be seen before alerts already waiting (the web "Action Required" prompt)
  @action errorFirst = (a: ErrorRnAlert) => {
    const before = this.alerts.length
    this.error(a)
    if (this.alerts.length > before) {
      this.alerts.unshift(this.alerts.pop() as TRnAlert)
    }
  }
  @action dismiss = () => {
    this.alerts.shift()
    this.alertsCount = this.alerts.length
  }
  // close this prompt wherever it waits
  @action remove = (prompt: PromptRnAlert) => {
    this.alerts = this.alerts.filter(
      a => !('prompt' in a && a.prompt === prompt),
    )
    this.alertsCount = this.alerts.length
  }
  // the Back key closes the front alert like its Cancel button: a prompt's
  // onDismiss must run, or code that waits for the answer waits forever
  // (the phone index prompt left SIP at "Connecting to SIP...", C06)
  dismissByBack = () => {
    const front = this.alerts[0]
    this.dismiss()
    if (front && 'prompt' in front) {
      front.prompt.onDismiss?.()
    }
  }
}

export const RnAlert = new RnAlertStore()
