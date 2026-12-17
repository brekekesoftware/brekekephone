import { ctx } from '#/stores/ctx'
import { intl } from '#/stores/intl'

export const getConnectionStatus = () => {
  const signedInId = ctx.auth.signedInId
  const serviceConnectingOrFailure = ctx.auth.pbxConnectingOrFailure()
    ? 'PBX'
    : ctx.auth.sipConnectingOrFailure()
      ? 'SIP'
      : ctx.auth.ucConnectingOrFailure()
        ? 'UC'
        : ''
  const isRequestRetrying = ctx.pbx.retryingRequests.length > 0

  const isFailure = ctx.auth.isConnFailure()
  let message = ''
  let isOffline = false
  let isRejected = false
  if (
    ctx.auth.pbxLoginFromAnotherPlace &&
    !ctx.auth.showMsgPbxLoginFromAnotherPlace
  ) {
    // logged in from another location but the notification has not been shown yet
    return {
      signedInId,
      message,
      isFailure: isFailure || isRequestRetrying,
      isOffline,
      isRejected,
      onPress: undefined,
    }
  }

  if (isFailure) {
    if (ctx.auth.pbxLoginRejected) {
      isRejected = !ctx.auth.getCurrentAccount()?.pbxPasswordHash
      message = isRejected
        ? intl`Sign-in rejected by PBX. Please check your account information`
        : intl`This link has expired. Ask for a new link.`
    } else if (ctx.auth.showMsgPbxLoginFromAnotherPlace) {
      message = intl`Logged in from another location as the same phone`
    } else if (ctx.auth.ucMfaRejected) {
      message = intl`UC refused the sign-in. Tap here to sign in again`
    } else if (ctx.auth.ucLoginFromAnotherPlace) {
      message = intl`UC signed in from another location`
    } else {
      ctx.toast.clearAll()
      isOffline = true
      message = intl`Internet connection failed`
    }
  } else if (!serviceConnectingOrFailure) {
    if (isRequestRetrying) {
      message = intl`Retrying connection...`
    }
  } else {
    message = intl`Connecting to ${serviceConnectingOrFailure}…`
  }

  // failed at least once and trying again (waiting for the backoff or connecting):
  // the banner shows the offline look, not "Connecting to ..." between two tries
  const failedBefore =
    ctx.auth.pbxTotalFailure +
      ctx.auth.sipTotalFailure +
      (ctx.auth.getCurrentAccount()?.ucEnabled ? ctx.auth.ucTotalFailure : 0) >
    0
  const isRetrying =
    !isFailure &&
    !!serviceConnectingOrFailure &&
    failedBefore &&
    !ctx.auth.pbxLoginRejected

  return {
    signedInId,
    message,
    isFailure,
    isOffline,
    isRejected,
    isRetrying,
    onPress:
      isFailure && !isRequestRetrying
        ? ctx.auth.resetFailureStateIncludePbxOrUc
        : undefined,
    serviceConnectingOrFailure,
  }
}

// board call-weak: in a call, the network is gone or coming back. SIP can still say 'success'
// for a while after Wi-Fi drops (its socket is not seen dead yet) while the PBX has failed.
export const isCallConnWeak = () => {
  if (ctx.auth.sipConnectingOrFailure()) {
    return true
  }
  const s = getConnectionStatus()
  return s.isOffline || !!s.isRetrying
}
