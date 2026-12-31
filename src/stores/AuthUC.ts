import { debounce } from 'lodash'
import type { Lambda } from 'mobx'
import { action, reaction } from 'mobx'

import { ucSignInSupersededError } from '#/api/uc'
import { Constants, Errors } from '#/brekekejs/ucclient'
import { defaultTimeout } from '#/config'
import type { ChatMessage } from '#/stores/chatStore'
import { ctx } from '#/stores/ctx'
import { intlDebug } from '#/stores/intl'
import { RnAlert } from '#/stores/RnAlert'
import { RnAppState } from '#/stores/RnAppState'
import { BackgroundTimer } from '#/utils/BackgroundTimer'
import { buildUcUrl } from '#/utils/ucUrl'
import { waitTimeout } from '#/utils/waitTimeout'

// UC sign-in only has a conditional client-side timeout (ucclient
// SIGN_IN_TIMEOUT_DEFAULT is 30s but its handler is a no-op unless
// _signInStatus === 2), so on a multi-account switch where the shared UC client
// is still wedged by a not-yet-torn-down session, ctx.uc.connect() can hang and
// ucState pins on 'connecting' forever. This app-side watchdog forces
// failure+retry so the state machine recovers (BUG-1256). It is deliberately
// longer than the 30s client timeout so it never pre-empts a connect the client
// itself would still resolve or reject.
const ucConnectingTimeoutMs = 45000
const ucCannotStartMfaCode = -73

export class AuthUC {
  private clearShouldAuthReaction?: Lambda
  private clearConnectingWatchdogReaction?: Lambda
  private clearGateTrackerReaction?: Lambda
  private connectingWatchdogTimeoutId = 0
  // The account whose sign-in owns the current 'connecting' ucState. Used to tell
  // a stale 'connecting' (left by a previous account) apart from a genuine
  // in-flight connect for the current account (BUG-1256).
  private connectingAccountId = ''
  private attempt = 0

  auth = () => {
    this.clearStaleConnecting()
    this.clearConnectingWatchdogReaction?.()
    // Key by account so connecting(B) -> connecting(A) resets the deadline;
    // fireImmediately arms even if ucState is already stuck on 'connecting' when
    // auth() re-registers the reaction.
    this.clearConnectingWatchdogReaction = reaction(
      () =>
        ctx.auth.ucState === 'connecting' ? ctx.auth.signedInId || '_' : '',
      this.onUcConnectingKeyChanged,
      { fireImmediately: true },
    )
    this.authWithCheck()
    // auth() runs again on every sign-in: one listener, else one drop is handled twice
    ctx.uc.off('connection-stopped', this.onConnectionStopped)
    ctx.uc.on('connection-stopped', this.onConnectionStopped)
    this.clearShouldAuthReaction?.()

    this.clearShouldAuthReaction = reaction(
      ctx.auth.ucShouldAuth,
      this.authWithCheckDebounced,
    )

    // BUG-1256 diagnostics: log every change of the inputs to ucShouldAuth (even
    // when the computed value stays false, which the ucShouldAuth reaction would
    // not fire on) so the exact blocking gate at pbxState=success /
    // isSignInByNotification-clear is captured in one repro.
    this.clearGateTrackerReaction?.()
    this.clearGateTrackerReaction = reaction(
      () =>
        `ucState=${ctx.auth.ucState} pbxState=${ctx.auth.pbxState} isSignInByNotif=${ctx.auth.isSignInByNotification} ucFromAnother=${ctx.auth.ucLoginFromAnotherPlace} signedInId=${ctx.auth.signedInId}`,
      snapshot =>
        console.log(
          `UC debug: gates ${snapshot} shouldAuth=${!!ctx.auth.ucShouldAuth()}`,
        ),
      { fireImmediately: true },
    )
  }

  // BUG-1256: a rapid multi-account switch (the FCM/PN switch path does not go
  // through authStore.resetPrevAccountConnection) can leave ucState pinned on
  // 'connecting' from the previous account's superseded sign-in. ucShouldAuth only
  // allows a fresh sign-in from 'stopped'/'failure', so the new account would wait
  // out the full 45s watchdog. Reset the stale state here so it connects as soon
  // as PBX is ready. Guarded by account id so a genuine in-flight connect for the
  // current account is never interrupted.
  @action private clearStaleConnecting = () => {
    if (ctx.auth.ucState !== 'connecting') {
      return
    }
    if (this.connectingAccountId !== ctx.auth.signedInId) {
      console.log(
        `UC debug: clearStaleConnecting reset connecting from=${this.connectingAccountId} for=${ctx.auth.signedInId}`,
      )
      ctx.auth.ucState = 'stopped'
    } else {
      console.log(
        `UC debug: clearStaleConnecting keep connecting (same account=${ctx.auth.signedInId})`,
      )
    }
  }
  @action dispose = () => {
    ctx.uc.off('connection-stopped', this.onConnectionStopped)
    this.clearShouldAuthReaction?.()
    this.clearConnectingWatchdogReaction?.()
    this.clearGateTrackerReaction?.()
    this.clearConnectingWatchdogTimeout()
    ctx.uc.disconnect()

    ctx.auth.ucState = 'stopped'
  }

  // Armed whenever ucState is 'connecting' (re-armed on account change),
  // disarmed as soon as it leaves 'connecting'.
  private onUcConnectingKeyChanged = (key: string) => {
    this.clearConnectingWatchdogTimeout()
    if (key) {
      this.connectingWatchdogTimeoutId = BackgroundTimer.setTimeout(
        this.onUcConnectingTimeout,
        ucConnectingTimeoutMs,
      )
    }
  }
  private clearConnectingWatchdogTimeout = () => {
    if (this.connectingWatchdogTimeoutId) {
      BackgroundTimer.clearTimeout(this.connectingWatchdogTimeoutId)
      this.connectingWatchdogTimeoutId = 0
    }
  }
  @action private onUcConnectingTimeout = () => {
    this.connectingWatchdogTimeoutId = 0
    if (ctx.auth.ucState !== 'connecting') {
      return
    }
    console.log(
      `UC debug: watchdog FIRED after ${ucConnectingTimeoutMs}ms, forcing failure+retry account=${ctx.auth.signedInId}`,
    )
    ctx.auth.ucState = 'failure'
    ctx.auth.ucTotalFailure += 1
    this.authWithCheck()
  }

  @action private authWithoutCatch = async () => {
    const attempt = ++this.attempt
    ctx.uc.disconnect()

    ctx.auth.ucState = 'connecting'
    this.connectingAccountId = ctx.auth.signedInId
    ctx.auth.ucLoginFromAnotherPlace = false
    const c = await ctx.pbx.getConfig()
    if (!c) {
      throw new Error('AuthUC.authWithoutCatch pbx.getConfig() undefined')
    }
    const ca = ctx.auth.getCurrentAccount()
    if (!ca) {
      return
    }
    const accountId = ca.id
    const { baseUrl, path } = buildUcUrl({
      ucHost: c['webphone.uc.host'],
      ucApp: c['webphone.uc.app'],
      pbxHostname: ca.pbxHostname,
      pbxPort: ca.pbxPort,
    })
    console.log(
      `UC debug: uc.connect start account=${accountId} url=${baseUrl}/${path}`,
    )
    // a sign-in the user did not ask for must not take chat from another device
    const modest =
      !ca.pushNotificationEnabled && RnAppState.currentState !== 'active'
    await ctx.uc.connect(ca, baseUrl, path, modest).catch(err => {
      // refused as a double login: the server still holds this app's own old socket
      if (
        !modest ||
        err.code !== Errors.PLEONASTIC_LOGIN ||
        attempt !== this.attempt
      ) {
        throw err
      }
      return ctx.uc.connect(ca, baseUrl, path)
    })
    console.log(
      `UC debug: uc.connect resolved account=${accountId} stillCurrent=${ctx.auth.signedInId === accountId}`,
    )
    if (ctx.auth.signedInId !== accountId) {
      return
    }
    this.loadUsers()
    this.loadUnreadChats(accountId, attempt).then(
      action(() => {
        // cut or replaced meanwhile: this client is signed out
        if (
          ctx.auth.signedInId !== accountId ||
          ctx.auth.ucState !== 'connecting' ||
          attempt !== this.attempt
        ) {
          return
        }
        ctx.auth.ucState = 'success'
        ctx.auth.ucTotalFailure = 0
        console.log(`UC debug: ucState=success account=${accountId}`)
      }),
    )
  }
  @action private authWithCheck = async () => {
    const shouldAuth = ctx.auth.ucShouldAuth()
    console.log(
      `UC debug: authWithCheck shouldAuth=${!!shouldAuth} ucState=${ctx.auth.ucState} pbxState=${ctx.auth.pbxState} isSignInByNotif=${ctx.auth.isSignInByNotification} ucLoginFromAnotherPlace=${ctx.auth.ucLoginFromAnotherPlace} ucTotalFailure=${ctx.auth.ucTotalFailure} signedInId=${ctx.auth.signedInId}`,
    )
    if (!shouldAuth) {
      return
    }
    if (ctx.auth.ucTotalFailure > 1) {
      ctx.auth.ucState = 'waiting'
      await waitTimeout(
        ctx.auth.ucTotalFailure < 5 ? ctx.auth.ucTotalFailure * 1000 : 15000,
      )
      if (ctx.auth.ucState !== 'waiting') {
        return
      }
    }
    this.authWithoutCatch().catch(
      action((err: Error) => {
        if (err === ucSignInSupersededError) {
          // A newer connect/disconnect (account switch or teardown) took over
          // this sign-in; let that one own ucState. Counting it as a failure
          // would spawn a competing retry that ping-pongs with the newer
          // attempt (BUG-1256).
          console.log('UC debug: sign-in superseded (ignored)')
          return
        }
        ctx.auth.ucState = 'failure'
        // another device holds chat: leave it there until the app is opened
        if ((err as { code?: number }).code === Errors.ALREADY_SIGNED_IN) {
          ctx.auth.isNetworkReturnRetry = false
          this.authWithCheck()
          return
        }
        if ((err as { code?: number }).code === ucCannotStartMfaCode) {
          ctx.auth.ucMfaRejected = true
          console.error(
            'Failed to connect to uc: -73 CANNOT_START_MFA, no retry until Reconnect',
          )
          // another sign-in gets the same -73 and can get the client blocked
          return
        }
        // the server refused the login: asking again in the background can get the client blocked
        if ((err as { code?: number }).code === Errors.LOGIN_FAILED) {
          ctx.auth.isNetworkReturnRetry = false
        }
        ctx.auth.ucTotalFailure += 1
        console.error('Failed to connect to uc:', err)
        this.authWithCheck()
      }),
    )
  }
  private authWithCheckDebounced = debounce(this.authWithCheck, defaultTimeout)

  @action private onConnectionStopped = (e: { code: number }) => {
    ctx.auth.ucState = 'failure'
    ctx.auth.ucTotalFailure += 1
    ctx.auth.ucLoginFromAnotherPlace = e.code === Errors.PLEONASTIC_LOGIN
    this.authWithCheck()
  }
  @action private loadUsers = () => {
    // update logic loadUcBuddyList when UC connect finish
    const ca = ctx.auth.getCurrentAccount()
    if (!ca) {
      return
    }
    if (ctx.auth.isBigMode() || !ca.pbxLocalAllUsers) {
      ctx.user.loadUcBuddyList()
    }
    const users = ctx.uc.getUsers()
    ctx.contact.ucUsers = users
  }
  private loadUnreadChats = (accountId: string, attempt: number) =>
    ctx.uc
      .getUnreadChats()
      .then(chats => this.onLoadUnreadChatsSuccess(chats, accountId))
      .catch((err: Error) => {
        // cut or replaced meanwhile: its failure is not the user's concern
        if (
          ctx.auth.signedInId !== accountId ||
          ctx.auth.ucState !== 'connecting' ||
          attempt !== this.attempt
        ) {
          console.log('UC debug: unread of a dropped sign-in failed', err)
          return
        }
        this.onLoadUnreadChatsFailure(err)
      })
  @action private onLoadUnreadChatsSuccess = (
    chats: {
      id: string
      text: string
      creator: string | undefined
      created: string
      confId?: string | null
    }[],
    accountId: string,
  ) => {
    if (ctx.auth.signedInId !== accountId) {
      return
    }
    chats.forEach(c0 => {
      // a live group message sits in the thread of its group and had its notice
      const group = c0.confId ? ctx.chat.getMessagesByThreadId(c0.confId) : []
      if (group.some(m => m.id === c0.id)) {
        return
      }
      const chat = c0 as any as ChatMessage
      const threadId = this.unreadGroupThreadId(c0.confId) || chat.creator
      ctx.chat.pushMessages(threadId, [chat], true)
    })
  }
  // the thread of the group an unread message was sent to, if chat knows the group
  private unreadGroupThreadId = (confId?: string | null) => {
    if (!confId) {
      return
    }
    if (ctx.chat.getGroupById(confId)) {
      return confId
    }
    // after a fresh start the group is not in the list yet
    const c = ctx.uc.getChatGroupInfo(confId)
    if (
      !c ||
      c.conf_status === Constants.CONF_STATUS_INACTIVE ||
      c.invite_properties?.webchatfromguest
    ) {
      return
    }
    ctx.chat.upsertGroup({
      id: confId,
      name: c.subject || confId,
      jointed: c.conf_status === Constants.CONF_STATUS_JOINED,
    })
    return confId
  }
  private onLoadUnreadChatsFailure = (err: Error) => {
    RnAlert.error({
      message: intlDebug`Failed to load unread chat messages`,
      err,
    })
  }
}

ctx.authUC = new AuthUC()
