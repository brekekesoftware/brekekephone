// embed setDeviceToken must not sign out or switch account while calls are up: that hangs them up
export const canSignOutOnConnectFail = (callCount: number) => callCount === 0
export const blocksAccountSwitch = (shouldSignIn: boolean, callCount: number) =>
  shouldSignIn && callCount > 0
