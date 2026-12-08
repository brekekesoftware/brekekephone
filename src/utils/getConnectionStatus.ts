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
      onPress: undefined,
    }
  }

  if (isFailure) {
    if (ctx.auth.pbxLoginRejected) {
      message = ctx.auth.getCurrentAccount()?.pbxPasswordHash
        ? intl`This link has expired. Ask for a new link.`
        : intl`Sign-in rejected by PBX. Please check your account information`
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
    message = intl`Connecting to ${serviceConnectingOrFailure}...`
  }

  return {
    signedInId,
    message,
    isFailure,
    isOffline,
    onPress:
      isFailure && !isRequestRetrying
        ? ctx.auth.resetFailureStateIncludePbxOrUc
        : undefined,
    serviceConnectingOrFailure,
  }
}
