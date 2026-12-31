import { debounce } from 'lodash'
import type { Lambda } from 'mobx'
import { action, reaction } from 'mobx'

import { PbxLoginRejectedError } from '#/api/pbx'
import { defaultTimeout } from '#/config'
import { ctx } from '#/stores/ctx'
import { waitTimeout } from '#/utils/waitTimeout'

// design account-busy: the sign-in form waits for the PBX answer, then Recents
export const leaveSignInForm = (fromForm: boolean) => {
  if (!fromForm || !ctx.auth.signInFromFormId) {
    return
  }
  ctx.auth.signInFromFormId = ''
  ctx.nav.goToPageIndex()
}

export class AuthPBX {
  private clearShouldAuthReaction?: Lambda

  auth = () => {
    this.authWithCheck()
    this.clearShouldAuthReaction?.()

    this.clearShouldAuthReaction = reaction(
      ctx.auth.pbxShouldAuth,
      this.authWithCheckDebounced,
    )
  }
  @action dispose = () => {
    console.log('PBX PN debug: disconnect by AuthPBX.dispose')
    this.clearShouldAuthReaction?.()
    this.clearShouldAuthReaction = undefined
    ctx.pbx.disconnect()

    ctx.auth.pbxState = 'stopped'
  }

  @action private authWithCheck = async () => {
    if (!ctx.auth.pbxShouldAuth()) {
      return
    }
    if (ctx.auth.pbxTotalFailure > 1) {
      ctx.auth.pbxState = 'waiting'
      const ms =
        ctx.auth.pbxTotalFailure < 5 ? ctx.auth.pbxTotalFailure * 1000 : 15000
      ctx.auth.retryAt = Date.now() + ms
      await waitTimeout(ms)
      if (ctx.auth.pbxState !== 'waiting') {
        return
      }
    }
    const ca = ctx.auth.getCurrentAccount()
    if (!ca) {
      return
    }
    console.log('PBX PN debug: disconnect by AuthPBX.authWithCheck')
    ctx.pbx.disconnect()
    ctx.auth.pbxState = 'connecting'
    const fromForm = ctx.auth.signInFromFormId === ca.id
    ctx.pbx
      .connect(ca)
      .then(connected => {
        if (!connected) {
          throw new Error('PBX login connection timed out')
        }
        if (ctx.auth.pwhashNewAccountId === ca.id) {
          ctx.auth.pwhashNewAccountId = ''
        }
        leaveSignInForm(fromForm)
      })
      .catch(
        action((err: Error) => {
          ctx.auth.pbxState = 'failure'
          ctx.auth.pbxTotalFailure += 1
          console.error('Failed to connect to pbx:', err)
          // asking a refused login again in the background can get the client blocked
          if (/Login failed/.test(String(err?.message ?? err))) {
            ctx.auth.isNetworkReturnRetry = false
          }
          if (err instanceof PbxLoginRejectedError) {
            ctx.auth.pbxLoginRejected = true
            // signed in from the form: show the form again with the refused banner
            if (fromForm && ctx.auth.signInFromFormId === ca.id) {
              ctx.auth.signInFromFormId = ''
              ctx.nav.goToPageAccountRefused(ca.id)
            }
            if (ca.pbxPasswordHash) {
              void ctx.auth.onPwhashRefused(ca)
            }
            return
          }
          // not refused (network, timeout): Recents shows the banner and the retries
          leaveSignInForm(fromForm)
          this.authWithCheck()
        }),
      )
  }
  private authWithCheckDebounced = debounce(this.authWithCheck, defaultTimeout)
}

ctx.authPBX = new AuthPBX()
