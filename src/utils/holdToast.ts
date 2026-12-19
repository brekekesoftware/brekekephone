import { when } from 'mobx'

import type { Call } from '#/stores/Call'
import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'

// Hold / Resume from the call page or the call bar. When the PBX did not take it the call
// goes back as it was and a JS toast says so, on iOS too: the native toast
// (BrekekeUtils.toast) is empty there (boards call-failed, call-resume-failed).
// The toast passes the offline banner (always = true).
export const toggleHoldWithToast = (c: Call) => {
  const holding = c.holding
  c.toggleHoldWithCheck()
  if (!c.rqLoadings['hold']) {
    return
  }
  when(
    () => !c.rqLoadings['hold'],
    () => {
      if (!holding && !c.holding && !c.isAboutToHangup && c.answered) {
        ctx.toast.warning(
          intl`Could not hold: the connection failed. The call goes on.`,
          undefined,
          true,
        )
      }
      if (holding && c.holding && !c.isAboutToHangup && c.answered) {
        ctx.toast.warning(
          intl`Could not resume: the connection failed. The call is still on hold.`,
          undefined,
          true,
        )
      }
    },
  )
}
